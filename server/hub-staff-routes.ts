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
import { pickupPartners } from "@shared/schema";
import { dayKey, recordPresence, staffPerformance, teamPerformance, updateTask, getTask, deleteTask } from "./staff-work";
import {
  DEPARTMENTS,
  LEAVE_TYPES,
  attendanceFor,
  clock,
  createGeneralTask,
  departmentsFor,
  getDepartments,
  getLeave,
  leaveDays,
  listLeave,
  listTasks,
  requestLeave,
  setDepartments,
  setLeaveStatus,
  setTaskProgress,
  summarizeAttendance,
  type Actor,
} from "./staff-hr";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");

function monthBounds(month?: unknown): { from: string; to: string } {
  const m = typeof month === "string" && /^\d{4}-\d{2}$/.test(month) ? month : dayKey(new Date()).slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, "0")}` };
}

function parseRange(q: any): { from: Date; to: Date } {
  const to = q.to ? new Date(String(q.to)) : new Date();
  const from = q.from ? new Date(String(q.from)) : new Date(Date.now() - 7 * 86_400_000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
    throw Object.assign(new Error("Invalid date range"), { status: 400 });
  }
  if (to.getTime() - from.getTime() > 400 * 86_400_000) {
    throw Object.assign(new Error("Pick a range of at most one year"), { status: 400 });
  }
  return { from, to };
}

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

  /* ----------------------------- Work tracking --------------------------- */

  // Signed-in app pings this every few minutes → sign-in, sign-off and active time per day.
  app.post("/api/hub-staff/me/heartbeat", isAuthenticated, async (req: any, res) => {
    try {
      const actor = req.hubActor as HubActor | undefined;
      if (!actor?.id) return res.json({ ok: false });
      const officeId = actor.officeId || (await storage.getOfficeByUserId(req.user.id))?.id;
      if (!officeId) return res.json({ ok: false });
      await recordPresence({ type: actor.type, id: actor.id, name: actor.name, officeId, branchId: actor.branchId });
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, "Heartbeat failed");
    }
  });

  // People work can be assigned to (any Hub user of the store may read this).
  app.get("/api/hub-staff/assignees", isAuthenticated, async (req: any, res) => {
    try {
      const office = await storage.getOfficeByUserId(req.user.id);
      if (!office) return res.status(404).json({ message: "XGoo organization was not found" });
      await ensureHubStaffTables();
      const isCommand = req.staffRole === "super_admin";
      const branchId = isCommand
        ? (typeof req.query.branchId === "string" && req.query.branchId) || null
        : req.staffMember?.branchId || null;
      if (!isCommand && !branchId) return res.json({ staff: [], partners: [] });
      const staffRows = await db
        .select()
        .from(hubStaffProfiles)
        .where(
          branchId
            ? and(eq(hubStaffProfiles.officeId, office.id), eq(hubStaffProfiles.branchId, branchId), eq(hubStaffProfiles.status, "active"))
            : and(eq(hubStaffProfiles.officeId, office.id), eq(hubStaffProfiles.status, "active")),
        )
        .orderBy(hubStaffProfiles.name);
      const partnerRows = await db
        .select({ id: pickupPartners.id, name: pickupPartners.name, branchId: pickupPartners.branchId, status: pickupPartners.status })
        .from(pickupPartners)
        .where(eq(pickupPartners.officeId, office.id));
      res.json({
        staff: staffRows.map((p) => ({
          type: "staff",
          id: p.id,
          name: p.name,
          role: hubRoleLabel(p.role),
          branchId: p.branchId,
        })),
        partners: partnerRows
          .filter((p) => p.status === "active" && (!branchId || !p.branchId || p.branchId === branchId))
          .map((p) => ({ type: "pickup_partner", id: p.id, name: p.name, role: "Pickup partner", branchId: p.branchId })),
      });
    } catch (error) {
      sendError(res, error, "Could not load staff");
    }
  });

  // One person's work: hours, sign-in/off, enquiries, shipments, packing, km — per day.
  app.get("/api/hub-staff/performance", isAuthenticated, async (req: any, res) => {
    try {
      const actorType = String(req.query.actorType || "staff");
      const actorId = String(req.query.actorId || "");
      if (!actorId) return res.status(400).json({ message: "Choose a person" });
      const { from, to } = parseRange(req.query);
      const actor = req.hubActor as HubActor | undefined;
      const isSelf = actor?.id === actorId;
      let officeId: string;
      if (isSelf && actor?.officeId) {
        officeId = actor.officeId;
      } else {
        // Admins only: Command, or the store admin of that person's store.
        let branchId: string | undefined = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
        if (!branchId && actorType === "staff") {
          const [p] = await db.select().from(hubStaffProfiles).where(eq(hubStaffProfiles.id, actorId));
          branchId = p?.branchId;
        }
        if (!branchId && actorType === "pickup_partner") {
          const [p] = await db.select().from(pickupPartners).where(eq(pickupPartners.id, actorId));
          branchId = p?.branchId || undefined;
        }
        const ctx = await requireStaffAdmin(req, res, branchId);
        if (!ctx) return;
        officeId = ctx.officeId;
      }
      res.json(await staffPerformance({ officeId, actorType, actorId, from, to }));
    } catch (error) {
      sendError(res, error, "Could not load performance");
    }
  });

  app.get("/api/hub-staff/team-performance", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const { from, to } = parseRange(req.query);
      await ensureHubStaffTables();
      const staffRows = await db
        .select()
        .from(hubStaffProfiles)
        .where(and(eq(hubStaffProfiles.officeId, ctx.officeId), eq(hubStaffProfiles.branchId, ctx.branchId)))
        .orderBy(hubStaffProfiles.name);
      const partnerRows = await db
        .select({ id: pickupPartners.id, name: pickupPartners.name, branchId: pickupPartners.branchId, status: pickupPartners.status })
        .from(pickupPartners)
        .where(eq(pickupPartners.officeId, ctx.officeId));
      const people = [
        ...staffRows
          .filter((p) => p.status === "active")
          .map((p) => ({ actorType: "staff", actorId: p.id, name: p.name, role: hubRoleLabel(p.role) })),
        ...partnerRows
          .filter((p) => p.status === "active" && (!p.branchId || p.branchId === ctx.branchId))
          .map((p) => ({ actorType: "pickup_partner", actorId: p.id, name: p.name, role: "Pickup partner" })),
      ];
      const depts = await departmentsFor(ctx.officeId);
      const team = await teamPerformance({ officeId: ctx.officeId, people, from, to });
      res.json({
        today: dayKey(new Date()),
        people: team.map((p) => ({ ...p, departments: depts.get(`${p.actorType}:${p.actorId}`) || [] })),
        catalog: { departments: DEPARTMENTS },
      });
    } catch (error) {
      sendError(res, error, "Could not load team performance");
    }
  });

  /* -------------------- My work (any signed-in person) -------------------- */

  async function meActor(req: any, res: Response): Promise<Actor | null> {
    const actor = req.hubActor as HubActor | undefined;
    if (!actor?.id) {
      res.status(400).json({ message: "Sign in to your staff profile first." });
      return null;
    }
    const officeId = actor.officeId || (await storage.getOfficeByUserId(req.user.id))?.id;
    if (!officeId) {
      res.status(404).json({ message: "XGoo organization was not found" });
      return null;
    }
    return { type: actor.type, id: actor.id, name: actor.name, officeId, branchId: actor.branchId };
  }

  app.get("/api/hub-staff/me/work", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const today = dayKey(new Date());
      const [departments, tasks, done, leaves, todayAtt, activity] = await Promise.all([
        getDepartments(me.type, me.id),
        listTasks({ officeId: me.officeId, staffId: me.id, status: "open" }),
        listTasks({ officeId: me.officeId, staffId: me.id, status: "done", limit: 20 }),
        listLeave({ officeId: me.officeId, actorType: me.type, actorId: me.id, limit: 30 }),
        attendanceFor(me.type, me.id, today, today),
        listHubActivity({ officeId: me.officeId, actorId: me.id, actorType: me.type, since: new Date(`${today}T00:00:00+05:30`), limit: 100 }),
      ]);
      res.json({
        me: { type: me.type, id: me.id, name: me.name },
        departments,
        today: todayAtt[0],
        tasks,
        doneTasks: done,
        leaves: leaves.map((l) => ({ ...l, days: leaveDays(l) })),
        activityToday: activity,
        catalog: { departments: DEPARTMENTS, leaveTypes: LEAVE_TYPES },
      });
    } catch (error) {
      sendError(res, error, "Could not load your work");
    }
  });

  app.get("/api/hub-staff/me/attendance", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const { from, to } = monthBounds(req.query.month);
      const days = await attendanceFor(me.type, me.id, from, to);
      res.json({ from, to, days, summary: summarizeAttendance(days) });
    } catch (error) {
      sendError(res, error, "Could not load attendance");
    }
  });

  app.post("/api/hub-staff/me/clock", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const body = z.object({ kind: z.enum(["in", "out"]), note: z.string().trim().max(300).optional() }).parse(req.body || {});
      await clock(me, body.kind, body.note);
      await recordPresence({ type: me.type, id: me.id, name: me.name, officeId: me.officeId, branchId: me.branchId });
      void recordHubActivity({
        officeId: me.officeId,
        branchId: me.branchId,
        actorType: me.type as any,
        actorId: me.id,
        actorName: me.name,
        accountUserId: req.user.id,
        action: body.kind === "in" ? "attendance.start_day" : "attendance.end_day",
        entityType: "attendance",
        entityId: me.id,
        summary: body.kind === "in" ? "Started the work day" : "Ended the work day",
      }).catch(() => undefined);
      const today = dayKey(new Date());
      res.json((await attendanceFor(me.type, me.id, today, today))[0]);
    } catch (error) {
      sendError(res, error, "Could not record attendance");
    }
  });

  app.post("/api/hub-staff/me/leave", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const body = z.object({
        leaveType: z.enum(Object.keys(LEAVE_TYPES) as [string, ...string[]]),
        fromDate: dateStr,
        toDate: dateStr,
        halfDay: z.boolean().default(false),
        reason: z.string().trim().max(1000).nullable().optional(),
      }).parse(req.body || {});
      const leave = await requestLeave(me, {
        leaveType: body.leaveType,
        fromDate: body.fromDate,
        toDate: body.halfDay ? body.fromDate : body.toDate,
        halfDay: body.halfDay,
        reason: body.reason || null,
      });
      void recordHubActivity({
        officeId: me.officeId,
        branchId: me.branchId,
        actorType: me.type as any,
        actorId: me.id,
        actorName: me.name,
        accountUserId: req.user.id,
        action: "leave.request",
        entityType: "leave",
        entityId: leave.id,
        summary: `Requested ${LEAVE_TYPES[body.leaveType as keyof typeof LEAVE_TYPES].toLowerCase()} ${leave.from_date}${leave.to_date !== leave.from_date ? ` to ${leave.to_date}` : ""}`,
      }).catch(() => undefined);
      res.json(leave);
    } catch (error) {
      sendError(res, error, "Could not request leave");
    }
  });

  app.post("/api/hub-staff/me/leave/:id/cancel", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const leave = await getLeave(me.officeId, req.params.id);
      if (!leave || leave.actor_id !== me.id) return res.status(404).json({ message: "Leave request not found" });
      if (leave.status !== "pending" && !(leave.status === "approved" && leave.from_date > dayKey(new Date()))) {
        return res.status(400).json({ message: "Only pending or future leave can be cancelled." });
      }
      res.json(await setLeaveStatus(leave.id, "cancelled", me.name));
    } catch (error) {
      sendError(res, error, "Could not cancel");
    }
  });

  // Staff update their own tasks (start / done / note).
  app.patch("/api/hub-staff/me/tasks/:id", isAuthenticated, async (req: any, res) => {
    try {
      const me = await meActor(req, res);
      if (!me) return;
      const body = z.object({
        status: z.enum(["assigned", "in_progress", "done"]),
        note: z.string().trim().max(1000).optional(),
      }).parse(req.body || {});
      const task = await getTask(me.officeId, req.params.id);
      if (!task || task.staff_id !== me.id) return res.status(404).json({ message: "Task not found" });
      await setTaskProgress(task.id, body.status, { id: me.id, name: me.name }, body.note);
      if (body.status === "done") {
        const t = task as any;
        void recordHubActivity({
          officeId: me.officeId,
          branchId: me.branchId,
          actorType: me.type as any,
          actorId: me.id,
          actorName: me.name,
          accountUserId: req.user.id,
          action: "task.done",
          entityType: task.entity_type === "shipment" ? "shipment" : "staff_task",
          entityId: task.entity_type === "shipment" ? task.entity_id : task.id,
          entityLabel: task.entity_label,
          summary: `Finished task: ${t.title || task.task}${task.entity_type === "shipment" ? ` (${task.entity_label})` : ""}`,
        }).catch(() => undefined);
      }
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, "Could not update the task");
    }
  });

  /* ----------------------- Admin: tasks, attendance, leave ----------------------- */

  async function personInStore(ctx: { officeId: string; branchId: string }, type: string, id: string) {
    if (type === "pickup_partner") {
      const [p] = await db.select().from(pickupPartners).where(eq(pickupPartners.id, id));
      if (!p || p.officeId !== ctx.officeId || (p.branchId && p.branchId !== ctx.branchId)) return null;
      return { type, id: p.id, name: p.name };
    }
    const [p] = await db.select().from(hubStaffProfiles).where(eq(hubStaffProfiles.id, id));
    if (!p || p.officeId !== ctx.officeId || p.branchId !== ctx.branchId) return null;
    return { type: "staff", id: p.id, name: p.name };
  }

  async function storePeople(ctx: { officeId: string; branchId: string }) {
    await ensureHubStaffTables();
    const staffRows = await db
      .select()
      .from(hubStaffProfiles)
      .where(and(eq(hubStaffProfiles.officeId, ctx.officeId), eq(hubStaffProfiles.branchId, ctx.branchId)))
      .orderBy(hubStaffProfiles.name);
    const partnerRows = await db
      .select({ id: pickupPartners.id, name: pickupPartners.name, branchId: pickupPartners.branchId, status: pickupPartners.status })
      .from(pickupPartners)
      .where(eq(pickupPartners.officeId, ctx.officeId));
    return [
      ...staffRows
        .filter((p) => p.status === "active")
        .map((p) => ({ actorType: "staff", actorId: p.id, name: p.name, role: hubRoleLabel(p.role, p.roleTitle) })),
      ...partnerRows
        .filter((p) => p.status === "active" && (!p.branchId || p.branchId === ctx.branchId))
        .map((p) => ({ actorType: "pickup_partner", actorId: p.id, name: p.name, role: "Pickup partner" })),
    ];
  }

  app.get("/api/hub-staff/tasks", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const status = ["open", "done", "all"].includes(String(req.query.status)) ? (String(req.query.status) as any) : "open";
      res.json(
        await listTasks({
          officeId: ctx.officeId,
          branchId: ctx.branchId,
          status,
          staffId: typeof req.query.staffId === "string" && req.query.staffId ? req.query.staffId : null,
          department: typeof req.query.department === "string" && req.query.department ? req.query.department : null,
        }),
      );
    } catch (error) {
      sendError(res, error, "Could not load tasks");
    }
  });

  app.post("/api/hub-staff/tasks", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        branchId: z.string().optional(),
        title: z.string().trim().min(2, "Describe the task").max(200),
        department: z.enum(Object.keys(DEPARTMENTS) as [string, ...string[]]).nullable().optional(),
        dueDate: dateStr.nullable().optional(),
        priority: z.enum(["low", "normal", "high"]).default("normal"),
        notes: z.string().trim().max(1000).nullable().optional(),
        staffType: z.enum(["staff", "pickup_partner"]).default("staff"),
        staffId: z.string().nullable().optional(),
      }).parse(req.body || {});
      const ctx = await requireStaffAdmin(req, res, body.branchId);
      if (!ctx) return;
      const person = body.staffId ? await personInStore(ctx, body.staffType, body.staffId) : null;
      if (body.staffId && !person) return res.status(400).json({ message: "Pick someone from this store" });
      const actor = req.hubActor as HubActor | undefined;
      res.json(
        await createGeneralTask({
          officeId: ctx.officeId,
          branchId: ctx.branchId,
          title: body.title,
          department: body.department || null,
          dueDate: body.dueDate || null,
          priority: body.priority,
          notes: body.notes || null,
          staff: person,
          assignedByName: actor?.name || "Admin",
        }),
      );
    } catch (error) {
      sendError(res, error, "Could not create the task");
    }
  });

  app.patch("/api/hub-staff/tasks/:id", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        branchId: z.string().optional(),
        status: z.enum(["assigned", "in_progress", "done", "cancelled"]).optional(),
        staffType: z.enum(["staff", "pickup_partner"]).optional(),
        staffId: z.string().nullable().optional(),
      }).parse(req.body || {});
      const ctx = await requireStaffAdmin(req, res, body.branchId);
      if (!ctx) return;
      const task = await getTask(ctx.officeId, req.params.id);
      if (!task || (task.branch_id && task.branch_id !== ctx.branchId)) return res.status(404).json({ message: "Task not found" });
      if (body.staffId !== undefined) {
        const person = body.staffId ? await personInStore(ctx, body.staffType || task.staff_type, body.staffId) : null;
        if (body.staffId && !person) return res.status(400).json({ message: "Pick someone from this store" });
        await updateTask(task.id, { staff: { type: person?.type || task.staff_type, id: person?.id || null, name: person?.name || null } });
      }
      if (body.status) {
        // An admin ticking it off credits the person it's assigned to.
        const credit = task.staff_id ? { id: task.staff_id, name: task.staff_name || "Staff" } : { id: null, name: (req.hubActor as HubActor)?.name || "Admin" };
        await setTaskProgress(task.id, body.status, credit);
      }
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, "Could not update the task");
    }
  });

  app.delete("/api/hub-staff/tasks/:id", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const task = await getTask(ctx.officeId, req.params.id);
      if (!task || (task.branch_id && task.branch_id !== ctx.branchId)) return res.status(404).json({ message: "Task not found" });
      await deleteTask(task.id);
      res.json({ deleted: true });
    } catch (error) {
      sendError(res, error, "Could not delete the task");
    }
  });

  app.put("/api/hub-staff/departments", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        branchId: z.string().optional(),
        actorType: z.enum(["staff", "pickup_partner"]),
        actorId: z.string().min(1),
        departments: z.array(z.string()).max(12),
      }).parse(req.body || {});
      const ctx = await requireStaffAdmin(req, res, body.branchId);
      if (!ctx) return;
      const person = await personInStore(ctx, body.actorType, body.actorId);
      if (!person) return res.status(404).json({ message: "Person not found in this store" });
      res.json({ departments: await setDepartments(ctx.officeId, body.actorType, body.actorId, body.departments) });
    } catch (error) {
      sendError(res, error, "Could not save departments");
    }
  });

  app.get("/api/hub-staff/attendance", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const { from, to } = monthBounds(req.query.month);
      const people = await storePeople(ctx);
      const depts = await departmentsFor(ctx.officeId);
      const rows = [];
      for (const p of people) {
        const days = await attendanceFor(p.actorType, p.actorId, from, to);
        rows.push({ ...p, departments: depts.get(`${p.actorType}:${p.actorId}`) || [], days, summary: summarizeAttendance(days) });
      }
      res.json({ from, to, today: dayKey(new Date()), people: rows, catalog: { departments: DEPARTMENTS, leaveTypes: LEAVE_TYPES } });
    } catch (error) {
      sendError(res, error, "Could not load attendance");
    }
  });

  app.get("/api/hub-staff/leave", isAuthenticated, async (req: any, res) => {
    try {
      const ctx = await requireStaffAdmin(req, res, req.query.branchId as string | undefined);
      if (!ctx) return;
      const status = typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : null;
      const rows = await listLeave({ officeId: ctx.officeId, branchId: ctx.branchId, status });
      res.json(rows.map((l) => ({ ...l, days: leaveDays(l) })));
    } catch (error) {
      sendError(res, error, "Could not load leave requests");
    }
  });

  app.post("/api/hub-staff/leave/:id/review", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        branchId: z.string().optional(),
        status: z.enum(["approved", "rejected"]),
        note: z.string().trim().max(500).optional(),
      }).parse(req.body || {});
      const ctx = await requireStaffAdmin(req, res, body.branchId);
      if (!ctx) return;
      const leave = await getLeave(ctx.officeId, req.params.id);
      if (!leave || (leave.branch_id && leave.branch_id !== ctx.branchId)) return res.status(404).json({ message: "Leave request not found" });
      const actor = req.hubActor as HubActor | undefined;
      res.json(await setLeaveStatus(leave.id, body.status, actor?.name || "Admin", body.note));
    } catch (error) {
      sendError(res, error, "Could not review the leave request");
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
