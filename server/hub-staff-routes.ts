import type { Express, Response } from "express";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  HUB_STAFF_ROLES,
  hubRoleLabel,
  hubStaffProfiles,
  normalizeHubPermissions,
  type HubStaffProfile,
} from "@shared/hub-staff";
import { isAuthenticated } from "./auth";
import { db } from "./db";
import {
  activeProfilesForBranch,
  ensureHubStaffTables,
  HUB_STAFF_SESSION_HOURS,
  hubActivityProgress,
  invalidateHubStaffCache,
  listHubActivity,
  recordHubActivity,
  signHubStaffSession,
  toPublicHubStaffProfile,
  type HubActor,
} from "./hub-staff";
import { storage } from "./storage";

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 5;
const pinSchema = z.string().regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits");
const roleKeys = HUB_STAFF_ROLES.map((r) => r.key) as [string, ...string[]];

const profileInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional().nullable(),
  email: z.string().trim().email().max(255).optional().nullable().or(z.literal("")),
  role: z.enum(roleKeys).default("counter"),
  roleTitle: z.string().trim().max(80).optional().nullable(),
  permissions: z.array(z.string()).optional(),
  pin: pinSchema.optional().or(z.literal("")),
  branchId: z.string().uuid().optional(),
});

const profileUpdateSchema = profileInputSchema
  .omit({ pin: true, branchId: true })
  .partial()
  .extend({ status: z.enum(["active", "inactive"]).optional() });

function fail(res: Response, status: number, message: string) {
  res.status(status).json({ message });
  return null;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ message: error.errors[0]?.message || "Check the details and try again." });
  }
  const status = (error as { status?: number })?.status;
  console.error(fallback, error);
  return res
    .status(typeof status === "number" ? status : 500)
    .json({ message: error instanceof Error ? error.message : fallback });
}

function permissionsFor(role: string, requested?: string[]) {
  const normalized = normalizeHubPermissions(requested);
  if (role === "custom" || normalized.length > 0) return normalized;
  return HUB_STAFF_ROLES.find((r) => r.key === role)?.permissions || [];
}

type AdminContext = {
  officeId: string;
  branchId: string;
  isCommand: boolean;
  actor: HubActor;
};

/**
 * Who may manage staff profiles: the Command super admin (for any store), a Hub
 * store manager login while the store has no profiles yet, or a staff profile
 * with the "staff" permission.
 */
async function requireStaffAdmin(req: any, res: Response, requestedBranchId?: string | null): Promise<AdminContext | null> {
  const office = await storage.getOfficeByUserId(req.user.id);
  if (!office) return fail(res, 404, "XGoo organization was not found");
  const actor = req.hubActor as HubActor;
  if (req.staffRole === "super_admin" || office.userId === req.user.id) {
    if (!requestedBranchId) return fail(res, 400, "Choose a store first.");
    const branch = await storage.getBranch(requestedBranchId);
    if (!branch || branch.officeId !== office.id) return fail(res, 400, "Invalid store.");
    return { officeId: office.id, branchId: branch.id, isCommand: true, actor };
  }
  const member = req.staffMember as { role?: string; branchId?: string | null } | undefined;
  if (!member?.branchId) return fail(res, 403, "This Hub login is not assigned to a store.");
  const allowed =
    actor?.type === "staff"
      ? Boolean(actor.permissions?.includes("staff"))
      : member.role === "branch_manager";
  if (!allowed) return fail(res, 403, "Only a store admin can manage staff.");
  return { officeId: office.id, branchId: member.branchId, isCommand: false, actor };
}

async function profileInStore(id: string, ctx: AdminContext) {
  await ensureHubStaffTables();
  const [profile] = await db
    .select()
    .from(hubStaffProfiles)
    .where(and(eq(hubStaffProfiles.id, id), eq(hubStaffProfiles.officeId, ctx.officeId)));
  if (!profile || profile.branchId !== ctx.branchId) return null;
  return profile;
}

/** A store must keep at least one active profile that can manage staff. */
async function wouldLeaveNoAdmin(branchId: string, changedId: string, next: { status?: string; permissions?: string[] } | null) {
  const current = await activeProfilesForBranch(branchId);
  const after: Array<{ permissions: string[] }> = current
    .filter((p) => p.id !== changedId)
    .map((p) => ({ permissions: (p.permissions as string[]) || [] }));
  if (next) {
    const before = current.find((p) => p.id === changedId);
    const status = next.status ?? (before ? "active" : "inactive");
    if (status === "active") {
      after.push({ permissions: next.permissions ?? ((before?.permissions as string[]) || []) });
    }
  }
  // Removing every profile is fine (the store goes back to no-PIN mode);
  // leaving profiles with nobody able to manage them is not.
  return after.length > 0 && !after.some((p) => p.permissions.includes("staff"));
}

/**
 * Which store's staff this login picks from: a store login uses its own store;
 * the Command super admin / organisation owner use the store they are operating.
 */
async function sessionStore(req: any, res: Response, requestedBranchId?: string | null) {
  const office = await storage.getOfficeByUserId(req.user.id);
  if (!office) return fail(res, 404, "XGoo organization was not found");
  const orgAdmin = req.staffRole === "super_admin" || office.userId === req.user.id;
  const ownBranch = orgAdmin ? null : (req.staffMember?.branchId as string | null | undefined) || null;
  const branchId = ownBranch || (orgAdmin ? requestedBranchId || null : null);
  if (!branchId) return { officeId: office.id, branchId: null, storeName: null, orgAdmin };
  const branch = await storage.getBranch(branchId);
  if (!branch || branch.officeId !== office.id) return fail(res, 400, "Invalid store.");
  return { officeId: office.id, branchId: branch.id, storeName: branch.name, orgAdmin };
}

export function registerHubStaffRoutes(app: Express) {
  /* ---------------------------- Session / PIN ---------------------------- */

  app.get("/api/hub-staff/session", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await sessionStore(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      if (!ctx.branchId) {
        return res.json({ required: false, mode: "unassigned", active: null, permissions: null, profiles: [] });
      }
      const profiles = await activeProfilesForBranch(ctx.branchId);
      const actor = req.hubActor as HubActor;
      const active = actor?.type === "staff" && actor.profile ? toPublicHubStaffProfile(actor.profile) : null;
      res.json({
        // Every Hub sign-in picks a staff profile; with none yet, admins set one up first.
        required: true,
        mode: ctx.orgAdmin ? "org" : "hub",
        storeId: ctx.branchId,
        storeName: ctx.storeName,
        setupNeeded: profiles.length === 0,
        canSetup: ctx.orgAdmin || req.staffMember?.role === "branch_manager",
        isStoreManagerLogin: req.staffMember?.role === "branch_manager",
        active: active && active.branchId === ctx.branchId ? active : null,
        permissions: active ? active.permissions || [] : null,
        profiles: profiles.map((p) => {
          const pub = toPublicHubStaffProfile(p);
          return {
            id: pub.id,
            name: pub.name,
            role: pub.role,
            roleLabel: hubRoleLabel(pub.role, pub.roleTitle),
            hasPin: pub.hasPin,
            locked: pub.locked,
          };
        }),
      });
    } catch (error) {
      sendError(res, error, "Could not load staff session");
    }
  });

  app.post("/api/hub-staff/session", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({ profileId: z.string().min(1), pin: z.string().min(1).max(12) }).parse(req.body);
      await ensureHubStaffTables();
      const [profile] = await db.select().from(hubStaffProfiles).where(eq(hubStaffProfiles.id, body.profileId));
      const ctx = profile ? await sessionStore(req, res, profile.branchId) : null;
      if (profile && !ctx) return;
      if (!profile || !ctx || profile.branchId !== ctx.branchId || profile.status !== "active") {
        return res.status(404).json({ message: "Staff profile not found." });
      }
      if (!profile.pinHash) {
        return res.status(400).json({ message: "No PIN is set for this profile yet. Ask your store admin to set one." });
      }
      if (profile.pinLockedUntil && new Date(profile.pinLockedUntil).getTime() > Date.now()) {
        const minutes = Math.ceil((new Date(profile.pinLockedUntil).getTime() - Date.now()) / 60_000);
        return res.status(423).json({ message: `Too many wrong PINs. Try again in ${minutes} min, or ask your store admin to reset it.` });
      }
      const ok = await bcrypt.compare(body.pin, profile.pinHash);
      if (!ok) {
        const attempts = (profile.pinFailedAttempts || 0) + 1;
        const locked = attempts >= MAX_PIN_ATTEMPTS;
        await db
          .update(hubStaffProfiles)
          .set({
            pinFailedAttempts: locked ? 0 : attempts,
            pinLockedUntil: locked ? new Date(Date.now() + PIN_LOCK_MINUTES * 60_000) : profile.pinLockedUntil,
          })
          .where(eq(hubStaffProfiles.id, profile.id));
        invalidateHubStaffCache(profile.branchId);
        return res.status(401).json({
          message: locked
            ? `Wrong PIN. This profile is locked for ${PIN_LOCK_MINUTES} minutes.`
            : `Wrong PIN. ${MAX_PIN_ATTEMPTS - attempts} ${MAX_PIN_ATTEMPTS - attempts === 1 ? "try" : "tries"} left.`,
        });
      }
      const [fresh] = await db
        .update(hubStaffProfiles)
        .set({ pinFailedAttempts: 0, pinLockedUntil: null, lastActiveAt: new Date() })
        .where(eq(hubStaffProfiles.id, profile.id))
        .returning();
      invalidateHubStaffCache(profile.branchId);
      const token = signHubStaffSession(fresh || profile, req.user.id);
      void recordHubActivity({
        officeId: profile.officeId,
        branchId: profile.branchId,
        actorType: "staff",
        actorId: profile.id,
        actorName: profile.name,
        accountUserId: req.user.id,
        action: "staff.sign_in",
        entityType: "staff_profile",
        entityId: profile.id,
        summary: "Signed in with PIN",
        method: "POST",
        path: "/api/hub-staff/session",
      }).catch(() => undefined);
      res.json({
        token,
        expiresAt: new Date(Date.now() + HUB_STAFF_SESSION_HOURS * 3_600_000).toISOString(),
        profile: toPublicHubStaffProfile(fresh || profile),
      });
    } catch (error) {
      sendError(res, error, "Could not sign in");
    }
  });

  app.delete("/api/hub-staff/session", isAuthenticated, async (req: any, res) => {
    const actor = req.hubActor as HubActor | undefined;
    if (actor?.type === "staff" && actor.officeId) {
      void recordHubActivity({
        officeId: actor.officeId,
        branchId: actor.branchId,
        actorType: "staff",
        actorId: actor.id,
        actorName: actor.name,
        accountUserId: req.user.id,
        action: "staff.sign_out",
        entityType: "staff_profile",
        entityId: actor.id,
        summary: "Signed out / switched staff",
        method: "DELETE",
        path: "/api/hub-staff/session",
      }).catch(() => undefined);
    }
    res.json({ success: true });
  });

  app.post("/api/hub-staff/me/pin", isAuthenticated, async (req: any, res) => {
    try {
      const actor = req.hubActor as HubActor | undefined;
      if (actor?.type !== "staff" || !actor.profile) {
        return res.status(400).json({ message: "Sign in to your staff profile first." });
      }
      const body = z.object({ currentPin: z.string().min(1), newPin: pinSchema }).parse(req.body);
      if (!actor.profile.pinHash || !(await bcrypt.compare(body.currentPin, actor.profile.pinHash))) {
        return res.status(401).json({ message: "Your current PIN is wrong." });
      }
      // Changing your own PIN keeps this session (sessionVersion is unchanged).
      await db
        .update(hubStaffProfiles)
        .set({ pinHash: await bcrypt.hash(body.newPin, 10), pinSetAt: new Date(), updatedAt: new Date() })
        .where(eq(hubStaffProfiles.id, actor.profile.id));
      invalidateHubStaffCache(actor.profile.branchId);
      void recordHubActivity({
        officeId: actor.profile.officeId,
        branchId: actor.profile.branchId,
        actorType: "staff",
        actorId: actor.profile.id,
        actorName: actor.profile.name,
        accountUserId: req.user.id,
        action: "staff.change_pin",
        entityType: "staff_profile",
        entityId: actor.profile.id,
        summary: "Changed own PIN",
      }).catch(() => undefined);
      res.json({ success: true });
    } catch (error) {
      sendError(res, error, "Could not change PIN");
    }
  });

  /* ----------------------------- Profiles -------------------------------- */

  app.get("/api/hub-staff/profiles", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      await ensureHubStaffTables();
      const rows = await db
        .select()
        .from(hubStaffProfiles)
        .where(and(eq(hubStaffProfiles.officeId, ctx.officeId), eq(hubStaffProfiles.branchId, ctx.branchId)))
        .orderBy(hubStaffProfiles.name);
      res.json(rows.map(toPublicHubStaffProfile));
    } catch (error) {
      sendError(res, error, "Could not load staff");
    }
  });

  app.post("/api/hub-staff/profiles", isAuthenticated, async (req: any, res) => {
    try {
      const body = profileInputSchema.parse(req.body);
      const ctx = await requireStaffAdmin(req, res, body.branchId);
      if (!ctx) return;
      const permissions = permissionsFor(body.role, body.permissions);
      const existing = await activeProfilesForBranch(ctx.branchId);
      if (existing.length === 0 && !permissions.includes("staff")) {
        return res.status(400).json({
          message: "The first staff profile must be able to manage staff (choose Store admin), so nobody gets locked out.",
        });
      }
      if (existing.length === 0 && !body.pin) {
        return res.status(400).json({ message: "Set a PIN for the first staff profile — it unlocks the store from now on." });
      }
      if (existing.some((p) => p.name.trim().toLowerCase() === body.name.trim().toLowerCase())) {
        return res.status(409).json({ message: "Someone with this name already exists in this store." });
      }
      const [created] = await db
        .insert(hubStaffProfiles)
        .values({
          officeId: ctx.officeId,
          branchId: ctx.branchId,
          name: body.name,
          phone: body.phone || null,
          email: body.email || null,
          role: body.role,
          roleTitle: body.roleTitle || null,
          permissions,
          pinHash: body.pin ? await bcrypt.hash(body.pin, 10) : null,
          pinSetAt: body.pin ? new Date() : null,
          createdByName: ctx.actor?.name || null,
        })
        .returning();
      invalidateHubStaffCache(ctx.branchId);
      res.status(201).json(toPublicHubStaffProfile(created));
    } catch (error) {
      sendError(res, error, "Could not add staff");
    }
  });

  app.patch("/api/hub-staff/profiles/:id", isAuthenticated, async (req: any, res) => {
    try {
      const body = profileUpdateSchema.parse(req.body);
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const profile = await profileInStore(req.params.id, ctx);
      if (!profile) return res.status(404).json({ message: "Staff profile not found." });
      const role = body.role ?? profile.role;
      const permissions =
        body.permissions !== undefined || body.role !== undefined
          ? permissionsFor(role, body.permissions)
          : (profile.permissions as string[]);
      if (await wouldLeaveNoAdmin(ctx.branchId, profile.id, { status: body.status, permissions })) {
        return res.status(400).json({ message: "Keep at least one active Store admin who can manage staff." });
      }
      if (body.name && body.name.trim().toLowerCase() !== profile.name.trim().toLowerCase()) {
        const others = await activeProfilesForBranch(ctx.branchId);
        if (others.some((p) => p.id !== profile.id && p.name.trim().toLowerCase() === body.name!.trim().toLowerCase())) {
          return res.status(409).json({ message: "Someone with this name already exists in this store." });
        }
      }
      const deactivating = body.status === "inactive" && profile.status !== "inactive";
      const [updated] = await db
        .update(hubStaffProfiles)
        .set({
          name: body.name ?? profile.name,
          phone: body.phone !== undefined ? body.phone || null : profile.phone,
          email: body.email !== undefined ? body.email || null : profile.email,
          role,
          roleTitle: body.roleTitle !== undefined ? body.roleTitle || null : profile.roleTitle,
          permissions,
          status: body.status ?? profile.status,
          sessionVersion: deactivating ? profile.sessionVersion + 1 : profile.sessionVersion,
          updatedAt: new Date(),
        })
        .where(eq(hubStaffProfiles.id, profile.id))
        .returning();
      invalidateHubStaffCache(ctx.branchId);
      res.json(toPublicHubStaffProfile(updated));
    } catch (error) {
      sendError(res, error, "Could not update staff");
    }
  });

  app.post("/api/hub-staff/profiles/:id/pin", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({ pin: pinSchema }).parse(req.body);
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const profile = await profileInStore(req.params.id, ctx);
      if (!profile) return res.status(404).json({ message: "Staff profile not found." });
      const isSelf = ctx.actor?.type === "staff" && ctx.actor.id === profile.id;
      const [updated] = await db
        .update(hubStaffProfiles)
        .set({
          pinHash: await bcrypt.hash(body.pin, 10),
          pinSetAt: new Date(),
          pinFailedAttempts: 0,
          pinLockedUntil: null,
          // Signs that person out everywhere, except when admins reset their own PIN.
          sessionVersion: isSelf ? profile.sessionVersion : profile.sessionVersion + 1,
          updatedAt: new Date(),
        })
        .where(eq(hubStaffProfiles.id, profile.id))
        .returning();
      invalidateHubStaffCache(ctx.branchId);
      res.json({ ...toPublicHubStaffProfile(updated), name: updated.name });
    } catch (error) {
      sendError(res, error, "Could not set PIN");
    }
  });

  app.delete("/api/hub-staff/profiles/:id", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const profile = await profileInStore(req.params.id, ctx);
      if (!profile) return res.status(404).json({ message: "Staff profile not found." });
      if (await wouldLeaveNoAdmin(ctx.branchId, profile.id, null)) {
        return res.status(400).json({ message: "Keep at least one active Store admin who can manage staff." });
      }
      await db.delete(hubStaffProfiles).where(eq(hubStaffProfiles.id, profile.id));
      invalidateHubStaffCache(ctx.branchId);
      res.json({ success: true, id: profile.id, name: profile.name });
    } catch (error) {
      sendError(res, error, "Could not remove staff");
    }
  });

  /* ---------------------------- Activity --------------------------------- */

  app.get("/api/hub-staff/activity", isAuthenticated, async (req: any, res) => {
    try {
      const entityId = typeof req.query.entityId === "string" ? req.query.entityId : null;
      const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
      const since = entityId ? null : new Date(Date.now() - days * 86_400_000);
      let officeId: string;
      let branchId: string | null;
      if (entityId) {
        // "Who did what" on one record: any Hub user of that store may look.
        const office = await storage.getOfficeByUserId(req.user.id);
        if (!office) return res.status(404).json({ message: "XGoo organization was not found" });
        officeId = office.id;
        branchId = req.staffRole === "super_admin" ? null : (req.staffMember?.branchId ?? null);
      } else {
        const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
        if (!ctx) return;
        officeId = ctx.officeId;
        branchId = ctx.branchId;
      }
      res.json(
        await listHubActivity({
          officeId,
          branchId,
          entityId,
          actorId: typeof req.query.actorId === "string" ? req.query.actorId : null,
          actorType: typeof req.query.actorType === "string" ? req.query.actorType : null,
          since,
          limit: Number(req.query.limit) || 200,
        }),
      );
    } catch (error) {
      sendError(res, error, "Could not load activity");
    }
  });

  app.get("/api/hub-staff/progress", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
      const since = new Date(Date.now() - days * 86_400_000);
      res.json({
        days,
        actors: await hubActivityProgress({ officeId: ctx.officeId, branchId: ctx.branchId, since }),
      });
    } catch (error) {
      sendError(res, error, "Could not load progress");
    }
  });
}

export type { HubStaffProfile };
