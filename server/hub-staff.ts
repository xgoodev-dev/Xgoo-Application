/**
 * Hub staff profiles + PIN sessions + activity log (server core).
 *
 * A Hub account (an office_members login tied to one store) can have several staff
 * profiles. Once a store has at least one active profile, every request from that
 * store's login must carry a staff session (header `x-hub-staff-session` or cookie
 * `xgoo_hub_staff`) obtained by picking a profile and entering its PIN. The active
 * profile's permissions limit which changes it can make, and every successful
 * change is written to `hub_activity_log` with who made it.
 *
 * Routes live in ./hub-staff-routes.ts; this file has no dependency on ./auth so
 * auth.ts can call applyHubStaffContext() from isAuthenticated.
 */
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import {
  hubActivityLog,
  hubPermissionForApiChange,
  hubProfileCan,
  hubStaffProfiles,
  type HubActorType,
  type HubStaffProfile,
  type PublicHubStaffProfile,
} from "@shared/hub-staff";
import { db, pool } from "./db";
import { storage } from "./storage";

const JWT_SECRET = process.env.SESSION_SECRET || "xgoo-session-secret-key-32chars-minimum-fallback";
export const HUB_STAFF_SESSION_HOURS = 16;
export const HUB_STAFF_HEADER = "x-hub-staff-session";
const HUB_STAFF_COOKIE = "xgoo_hub_staff";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export type HubActor = {
  type: HubActorType;
  id: string | null;
  name: string;
  officeId: string | null;
  branchId: string | null;
  /** null = unrestricted (Command admin, or a store without staff profiles yet). */
  permissions: string[] | null;
  profile?: HubStaffProfile;
};

/* -------------------------------------------------------------------------- */
/* Tables                                                                      */
/* -------------------------------------------------------------------------- */

export const HUB_STAFF_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS hub_staff_profiles (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id varchar NOT NULL,
  branch_id varchar NOT NULL,
  name varchar(120) NOT NULL,
  phone varchar(20),
  email varchar(255),
  role varchar(40) NOT NULL DEFAULT 'counter',
  role_title varchar(80),
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  pin_hash varchar(255),
  pin_set_at timestamp,
  pin_failed_attempts integer NOT NULL DEFAULT 0,
  pin_locked_until timestamp,
  session_version integer NOT NULL DEFAULT 1,
  status varchar(20) NOT NULL DEFAULT 'active',
  last_active_at timestamp,
  created_by_name varchar(160),
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hub_staff_profiles_branch ON hub_staff_profiles (branch_id, status);
CREATE INDEX IF NOT EXISTS idx_hub_staff_profiles_office ON hub_staff_profiles (office_id);
CREATE TABLE IF NOT EXISTS hub_activity_log (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id varchar NOT NULL,
  branch_id varchar,
  actor_type varchar(20) NOT NULL,
  actor_id varchar,
  actor_name varchar(160) NOT NULL,
  account_user_id varchar,
  action varchar(80) NOT NULL,
  entity_type varchar(40),
  entity_id varchar(80),
  entity_label varchar(120),
  summary text NOT NULL,
  method varchar(8),
  path varchar(255),
  created_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hub_activity_office_time ON hub_activity_log (office_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_branch_time ON hub_activity_log (branch_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_actor ON hub_activity_log (actor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_entity ON hub_activity_log (entity_id);
`;

let tablesReady: Promise<void> | null = null;
export function ensureHubStaffTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = pool
      .query(HUB_STAFF_TABLES_SQL)
      .then(() => undefined)
      .catch((error: unknown) => {
        tablesReady = null;
        throw error;
      });
  }
  return tablesReady;
}

/* -------------------------------------------------------------------------- */
/* Profiles cache                                                              */
/* -------------------------------------------------------------------------- */

const CACHE_MS = 15_000;
const branchCache = new Map<string, { at: number; profiles: HubStaffProfile[] }>();

export function invalidateHubStaffCache(branchId?: string | null) {
  if (branchId) branchCache.delete(branchId);
  else branchCache.clear();
}

export async function activeProfilesForBranch(branchId: string): Promise<HubStaffProfile[]> {
  const cached = branchCache.get(branchId);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.profiles;
  await ensureHubStaffTables();
  const profiles = await db
    .select()
    .from(hubStaffProfiles)
    .where(and(eq(hubStaffProfiles.branchId, branchId), eq(hubStaffProfiles.status, "active")))
    .orderBy(hubStaffProfiles.name);
  branchCache.set(branchId, { at: Date.now(), profiles });
  return profiles;
}

export function toPublicHubStaffProfile(profile: HubStaffProfile): PublicHubStaffProfile {
  const { pinHash, sessionVersion: _sv, ...rest } = profile;
  return {
    ...rest,
    permissions: Array.isArray(profile.permissions) ? profile.permissions : [],
    hasPin: Boolean(pinHash),
    locked: Boolean(profile.pinLockedUntil && new Date(profile.pinLockedUntil).getTime() > Date.now()),
  };
}

/* -------------------------------------------------------------------------- */
/* Session tokens                                                              */
/* -------------------------------------------------------------------------- */

type HubStaffTokenPayload = { typ: "hub_staff"; pid: string; uid: string; bid: string; sv: number };

export function signHubStaffSession(profile: HubStaffProfile, userId: string) {
  const payload: HubStaffTokenPayload = {
    typ: "hub_staff",
    pid: profile.id,
    uid: userId,
    bid: profile.branchId,
    sv: profile.sessionVersion,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: `${HUB_STAFF_SESSION_HOURS}h` });
}

function readHubStaffToken(req: Request): string | null {
  const header = req.headers[HUB_STAFF_HEADER];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  if (fromHeader?.trim()) return fromHeader.trim();
  const cookie = req.headers.cookie || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${HUB_STAFF_COOKIE}=([^;]+)`));
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function profileFromToken(token: string | null, userId: string, branchId: string, profiles: HubStaffProfile[]) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET) as Partial<HubStaffTokenPayload>;
    if (payload.typ !== "hub_staff" || payload.uid !== userId || payload.bid !== branchId) return null;
    const profile = profiles.find((p) => p.id === payload.pid);
    if (!profile || profile.sessionVersion !== payload.sv) return null;
    return profile;
  } catch {
    return null;
  }
}

/**
 * For logins that are not tied to one store (Command super admin, organisation
 * owner): the staff session may be for any store of their organisation.
 */
async function profileFromAnyStoreToken(token: string | null, userId: string) {
  if (!token) return null;
  let payload: Partial<HubStaffTokenPayload>;
  try {
    payload = jwt.verify(token, JWT_SECRET) as Partial<HubStaffTokenPayload>;
  } catch {
    return null;
  }
  if (payload.typ !== "hub_staff" || payload.uid !== userId || !payload.bid) return null;
  const profiles = await activeProfilesForBranch(payload.bid);
  const profile = profileFromToken(token, userId, payload.bid, profiles);
  if (!profile) return null;
  const office = await storage.getOfficeByUserId(userId);
  return office && office.id === profile.officeId ? profile : null;
}

function staffActor(profile: HubStaffProfile): HubActor {
  return {
    type: "staff",
    id: profile.id,
    name: profile.name,
    officeId: profile.officeId,
    branchId: profile.branchId,
    permissions: Array.isArray(profile.permissions) ? profile.permissions : [],
    profile,
  };
}

function enforceProfilePermission(req: Request, res: Response, profile: HubStaffProfile) {
  if (!MUTATING.has(req.method)) return true;
  const permissions = Array.isArray(profile.permissions) ? profile.permissions : [];
  if (hubProfileCan(permissions, hubPermissionForApiChange(requestPath(req)))) return true;
  res.status(403).json({
    message: `${profile.name} does not have access to do this. Ask your store admin to update your role.`,
    code: "STAFF_PERMISSION",
  });
  return false;
}

/* -------------------------------------------------------------------------- */
/* Request context (called from isAuthenticated)                               */
/* -------------------------------------------------------------------------- */

function requestPath(req: Request) {
  return (req.originalUrl || req.url || "").split("?")[0];
}

/** Requests a Hub login may make before a staff profile is unlocked. */
function isPinExempt(req: Request) {
  const path = requestPath(req);
  if (path.startsWith("/api/hub-staff/session")) return true;
  if (path.startsWith("/api/auth/")) return true;
  if (req.method === "GET" && (path === "/api/staff/me" || path === "/api/office" || path === "/api/branches")) {
    return true;
  }
  return false;
}

/**
 * Resolves who is acting for this request, enforces the PIN step and the active
 * profile's permissions, and arranges for successful changes to be logged.
 * Returns false when it already sent a response.
 */
export async function applyHubStaffContext(req: Request, res: Response): Promise<boolean> {
  const r = req as any;
  const userId: string = r.user?.id;
  const member = r.staffMember as
    | { officeId?: string; branchId?: string | null; displayName?: string | null; email?: string }
    | undefined;
  const accountName = member?.displayName || r.user?.user_metadata?.full_name || r.user?.email || "Hub account";

  const branchId = r.staffRole === "super_admin" ? null : member?.branchId || null;
  if (!branchId) {
    // Command super admin / organisation owner: unrestricted, unless they picked a
    // staff profile in Hub — then they act (and are limited) as that person.
    const asStaff = await profileFromAnyStoreToken(readHubStaffToken(req), userId).catch(() => null);
    if (asStaff) {
      if (!enforceProfilePermission(req, res, asStaff)) return false;
      r.hubActor = staffActor(asStaff);
    } else {
      r.hubActor = {
        type: r.staffRole === "super_admin" ? "command_admin" : "hub_account",
        id: userId,
        name:
          r.staffRole === "super_admin" && accountName === "Hub account" ? "XGoo Command admin" : accountName,
        officeId: member?.officeId || null,
        branchId: null,
        permissions: null,
      } satisfies HubActor;
    }
    attachActivityLogger(req, res);
    return true;
  }

  const hubAccount: HubActor = {
    type: "hub_account",
    id: userId,
    name: accountName,
    officeId: member?.officeId || null,
    branchId,
    permissions: null,
  };

  let profiles: HubStaffProfile[];
  try {
    profiles = await activeProfilesForBranch(branchId);
  } catch (error) {
    // Never lock a store out because the staff tables are unavailable.
    console.error("Hub staff profiles unavailable:", error);
    r.hubActor = hubAccount;
    return true;
  }

  if (profiles.length === 0) {
    r.hubActor = hubAccount;
    attachActivityLogger(req, res);
    return true;
  }

  const profile = profileFromToken(readHubStaffToken(req), userId, branchId, profiles);
  if (!profile) {
    if (isPinExempt(req)) {
      r.hubActor = { ...hubAccount, permissions: [] } satisfies HubActor;
      return true;
    }
    res.status(428).json({
      message: "Choose your staff profile and enter your PIN to continue.",
      code: "STAFF_PIN_REQUIRED",
    });
    return false;
  }

  const permissions = Array.isArray(profile.permissions) ? profile.permissions : [];
  r.hubActor = {
    type: "staff",
    id: profile.id,
    name: profile.name,
    officeId: profile.officeId,
    branchId,
    permissions,
    profile,
  } satisfies HubActor;

  if (MUTATING.has(req.method)) {
    const needed = hubPermissionForApiChange(requestPath(req));
    if (!hubProfileCan(permissions, needed)) {
      res.status(403).json({
        message: `${profile.name} does not have access to do this. Ask your store admin to update your role.`,
        code: "STAFF_PERMISSION",
      });
      return false;
    }
  }
  attachActivityLogger(req, res);
  return true;
}

/* -------------------------------------------------------------------------- */
/* Activity log                                                                */
/* -------------------------------------------------------------------------- */

export type ActivityInput = {
  officeId: string;
  branchId?: string | null;
  actorType: HubActorType;
  actorId?: string | null;
  actorName: string;
  accountUserId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  entityLabel?: string | null;
  summary: string;
  method?: string | null;
  path?: string | null;
};

export async function recordHubActivity(entry: ActivityInput) {
  await ensureHubStaffTables();
  await db.insert(hubActivityLog).values({
    officeId: entry.officeId,
    branchId: entry.branchId || null,
    actorType: entry.actorType,
    actorId: entry.actorId || null,
    actorName: entry.actorName.slice(0, 160),
    accountUserId: entry.accountUserId || null,
    action: entry.action.slice(0, 80),
    entityType: entry.entityType?.slice(0, 40) || null,
    entityId: entry.entityId?.slice(0, 80) || null,
    entityLabel: entry.entityLabel?.slice(0, 120) || null,
    summary: entry.summary.slice(0, 500),
    method: entry.method || null,
    path: entry.path?.slice(0, 255) || null,
  });
  if (entry.actorType === "staff" && entry.actorId) {
    await db
      .update(hubStaffProfiles)
      .set({ lastActiveAt: new Date() })
      .where(eq(hubStaffProfiles.id, entry.actorId));
  }
}

/** Calls that change nothing worth showing (quotes, AI helpers, uploads, number previews). */
const SKIP_LOG = [
  /^\/api\/ai\//,
  /^\/api\/pricing\/quote/,
  /^\/api\/booking\/rate-calculator/,
  /^\/api\/command\/rate-calculator/,
  /^\/api\/shipments\/next-booking-number/,
  /^\/api\/uploads\//,
  /^\/api\/tariffs\/(preview|compare)/,
  /^\/api\/hub-staff\/session/,
  /^\/api\/hub-staff\/me\//,
  /^\/api\/auth\//,
  /^\/api\/whatsapp\/webhook/,
];

function attachActivityLogger(req: Request, res: Response) {
  if (!MUTATING.has(req.method)) return;
  const path = requestPath(req);
  if (!path.startsWith("/api/") || SKIP_LOG.some((re) => re.test(path))) return;
  let responseBody: unknown;
  const originalJson = res.json.bind(res);
  (res as any).json = (payload: unknown) => {
    responseBody = payload;
    return originalJson(payload);
  };
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const r = req as any;
    const actor = r.hubActor as HubActor | undefined;
    if (!actor) return;
    void (async () => {
      const resolvedOfficeId =
        actor.officeId || (r.user?.id ? (await storage.getOfficeByUserId(r.user.id))?.id : null);
      if (!resolvedOfficeId) return;
      const described = describeApiChange(req.method, path, req.body, responseBody);
      await recordHubActivity({
        officeId: resolvedOfficeId,
        branchId: actor.branchId || bodyBranchId(req.body, responseBody),
        actorType: actor.type,
        actorId: actor.id,
        actorName: actor.name,
        accountUserId: r.user?.id,
        method: req.method,
        path,
        ...described,
      });
    })().catch((error) => console.warn("Could not record Hub activity:", error));
  });
}

function bodyBranchId(reqBody: unknown, resBody: unknown): string | null {
  for (const source of [resBody, reqBody]) {
    const value = (source as { branchId?: unknown } | null)?.branchId;
    if (typeof value === "string" && value) return value;
  }
  return null;
}

const RESOURCE_LABELS: Record<string, [string, string]> = {
  shipments: ["shipment", "shipment"],
  "booking-requests": ["booking_request", "booking request"],
  "booking-camera-drafts": ["camera_draft", "camera booking draft"],
  customers: ["customer", "customer"],
  quotations: ["quotation", "quotation"],
  invoices: ["invoice", "invoice"],
  "consolidated-invoices": ["consolidated_invoice", "consolidated invoice"],
  "pickup-partners": ["pickup_partner", "pickup partner"],
  "pickup-fuel/claims": ["fuel_claim", "fuel claim"],
  "pickup-fuel/rates": ["fuel_rates", "fuel rates"],
  "hub-staff/profiles": ["staff_profile", "staff profile"],
  "staff-members": ["hub_login", "Hub login"],
  branches: ["store", "store"],
  office: ["office", "organisation settings"],
  partners: ["courier_partner", "courier partner"],
  tariffs: ["rate_card", "rate card"],
  whatsapp: ["whatsapp", "WhatsApp"],
  integrations: ["integration", "integration"],
  "demo-data": ["demo_data", "demo data"],
  "staff-tasks": ["staff_task", "shipment task"],
  "hub-staff/tasks": ["staff_task", "task"],
  "hub-staff/leave": ["leave", "leave request"],
  "hub-staff/departments": ["staff_profile", "staff departments"],
};

function looksLikeId(segment: string | undefined) {
  if (!segment) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(segment) || /^\d+$/.test(segment) || /^[A-Z0-9-]{6,}$/.test(segment);
}

function humanize(segment: string) {
  return segment.replace(/[-_]+/g, " ").trim();
}

function pickLabel(...sources: unknown[]): string | null {
  const keys = [
    "bookingNumber",
    "awbNumber",
    "invoiceNumber",
    "quotationNumber",
    "requestNumber",
    "xgooOrderId",
    "name",
    "displayName",
  ];
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    const candidates = [source, ...Object.values(source as Record<string, unknown>).filter((v) => v && typeof v === "object")];
    for (const candidate of candidates) {
      for (const key of keys) {
        const value = (candidate as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) return value.trim().slice(0, 120);
        if (typeof value === "number") return String(value);
      }
    }
  }
  return null;
}

function cap(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function describeApiChange(method: string, path: string, reqBody: unknown, resBody: unknown) {
  const segments = path.replace(/^\/api\//, "").split("/").filter(Boolean);
  let resourceKey = segments[0] || "api";
  let rest = segments.slice(1);
  const twoPart = `${segments[0]}/${segments[1]}`;
  if (segments[1] && !looksLikeId(segments[1]) && RESOURCE_LABELS[twoPart]) {
    resourceKey = twoPart;
    rest = segments.slice(2);
  }
  const [entityType, label] = RESOURCE_LABELS[resourceKey] || [humanize(resourceKey).replace(/ /g, "_"), humanize(resourceKey)];
  const pathId = looksLikeId(rest[0]) ? rest[0] : null;
  const sub = (pathId ? rest.slice(1) : rest).map(humanize).join(" ");
  const resId = (resBody as { id?: unknown } | null)?.id;
  const entityId = pathId || (typeof resId === "string" ? resId : null);
  const entityLabel = pickLabel(resBody, reqBody);
  const status = (reqBody as { status?: unknown } | null)?.status;
  const suffix = entityLabel ? ` ${entityLabel}` : "";

  if (resourceKey === "hub-staff/profiles" && sub === "pin") {
    return { action: "staff_profile.pin", entityType, entityId, entityLabel, summary: `Set the PIN for${suffix || " a staff profile"}` };
  }

  if (resourceKey === "booking-requests" && (sub === "follow up" || sub === "follow up done")) {
    const what = suffix ? ` for enquiry${suffix}` : "";
    const summary =
      sub === "follow up done"
        ? `Follow-up done${what}`
        : method === "DELETE"
          ? `Removed the follow-up${what}`
          : `Set a follow-up${what}`;
    const action = sub === "follow up done" ? "follow_up.done" : method === "DELETE" ? "follow_up.clear" : "follow_up.set";
    return { action: `${entityType}.${action}`, entityType, entityId, entityLabel, summary };
  }

  if (sub) {
    const verb = cap(sub);
    return {
      action: `${entityType}.${sub.replace(/ /g, "_")}`.slice(0, 80),
      entityType,
      entityId,
      entityLabel,
      summary: `${verb} — ${label}${suffix}`,
    };
  }
  if (method === "POST") {
    return { action: `${entityType}.create`, entityType, entityId, entityLabel, summary: `Created ${label}${suffix}` };
  }
  if (method === "DELETE") {
    return { action: `${entityType}.delete`, entityType, entityId, entityLabel, summary: `Deleted ${label}${suffix}` };
  }
  if (typeof status === "string" && status) {
    return {
      action: `${entityType}.status`,
      entityType,
      entityId,
      entityLabel,
      summary: `Set ${label}${suffix} to ${humanize(status)}`,
    };
  }
  return { action: `${entityType}.update`, entityType, entityId, entityLabel, summary: `Updated ${label}${suffix}` };
}

/* -------------------------------------------------------------------------- */
/* Pickup partner actions (mobile partner app)                                 */
/* -------------------------------------------------------------------------- */

const PICKUP_JOB_ACTIONS: Record<string, string> = {
  accept: "Accepted pickup",
  decline: "Declined pickup",
  "en-route": "On the way to pickup",
  arrive: "Arrived at pickup",
  inspect: "Inspected parcel",
  quote: "Sent quote to customer",
  "quote-store": "Sent store-visit quote",
  pack: "Packed parcel",
  hub: "Dropped parcel at Hub",
  awb: "Created AWB",
  complete: "Completed pickup",
};

/** Logs pickup-partner app actions (job steps, duty, fuel requests). */
export function attachPickupPartnerLogger(req: Request, res: Response) {
  if (req.method !== "POST") return;
  const path = requestPath(req);
  let action: string | null = null;
  let summary: string | null = null;
  let entityType: string | null = null;
  let entityId: string | null = null;
  const job = path.match(/^\/api\/pickup\/jobs\/([^/]+)\/([a-z-]+)$/);
  if (job && PICKUP_JOB_ACTIONS[job[2]]) {
    action = `pickup_job.${job[2].replace(/-/g, "_")}`;
    summary = PICKUP_JOB_ACTIONS[job[2]];
    entityType = "pickup_job";
    entityId = job[1];
  } else if (path === "/api/pickup/duty/start") {
    action = "pickup_duty.start";
    summary = "Started duty";
  } else if (path === "/api/pickup/duty/stop") {
    action = "pickup_duty.stop";
    summary = "Ended duty";
  } else if (path === "/api/pickup/fuel/claims") {
    action = "fuel_claim.create";
    summary = "Requested fuel reimbursement";
    entityType = "fuel_claim";
  }
  if (!action || !summary) return;
  let responseBody: unknown;
  const originalJson = res.json.bind(res);
  (res as any).json = (payload: unknown) => {
    responseBody = payload;
    return originalJson(payload);
  };
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const partner = (req as any).pickupPartner as
      | { id: string; name: string; officeId: string; branchId?: string | null }
      | undefined;
    if (!partner) return;
    const label = pickLabel(responseBody, (responseBody as { request?: unknown } | null)?.request);
    const resId = (responseBody as { id?: unknown } | null)?.id;
    void recordHubActivity({
      officeId: partner.officeId,
      branchId: partner.branchId || null,
      actorType: "pickup_partner",
      actorId: partner.id,
      actorName: partner.name,
      action: action!,
      entityType,
      entityId: entityId || (typeof resId === "string" ? resId : null),
      entityLabel: label,
      summary: label ? `${summary} ${label}` : summary!,
      method: req.method,
      path,
    }).catch((error) => console.warn("Could not record pickup activity:", error));
  });
}

/* -------------------------------------------------------------------------- */
/* Queries                                                                     */
/* -------------------------------------------------------------------------- */

export async function listHubActivity(filter: {
  officeId: string;
  branchId?: string | null;
  actorId?: string | null;
  actorType?: string | null;
  entityId?: string | null;
  since?: Date | null;
  limit?: number;
}) {
  await ensureHubStaffTables();
  const conditions = [eq(hubActivityLog.officeId, filter.officeId)];
  if (filter.branchId) conditions.push(eq(hubActivityLog.branchId, filter.branchId));
  if (filter.actorId) conditions.push(eq(hubActivityLog.actorId, filter.actorId));
  if (filter.actorType) conditions.push(eq(hubActivityLog.actorType, filter.actorType));
  if (filter.entityId) conditions.push(eq(hubActivityLog.entityId, filter.entityId));
  if (filter.since) conditions.push(gte(hubActivityLog.createdAt, filter.since));
  return db
    .select()
    .from(hubActivityLog)
    .where(and(...conditions))
    .orderBy(desc(hubActivityLog.createdAt))
    .limit(Math.min(Math.max(filter.limit || 100, 1), 500));
}

export type HubActorProgress = {
  actorType: string;
  actorId: string | null;
  actorName: string;
  total: number;
  today: number;
  bookings: number;
  statusChanges: number;
  invoices: number;
  pickups: number;
  lastActiveAt: string | null;
};

export async function hubActivityProgress(filter: { officeId: string; branchId?: string | null; since: Date }) {
  await ensureHubStaffTables();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const conditions = [eq(hubActivityLog.officeId, filter.officeId), gte(hubActivityLog.createdAt, filter.since)];
  if (filter.branchId) conditions.push(eq(hubActivityLog.branchId, filter.branchId));
  const rows = await db
    .select({
      actorType: hubActivityLog.actorType,
      actorId: hubActivityLog.actorId,
      actorName: sql<string>`max(${hubActivityLog.actorName})`,
      total: sql<number>`count(*)::int`,
      today: sql<number>`count(*) filter (where ${hubActivityLog.createdAt} >= ${startOfToday})::int`,
      bookings: sql<number>`count(*) filter (where ${hubActivityLog.action} = 'shipment.create')::int`,
      statusChanges: sql<number>`count(*) filter (where ${hubActivityLog.action} like '%.status')::int`,
      invoices: sql<number>`count(*) filter (where ${hubActivityLog.entityType} in ('invoice','quotation','consolidated_invoice'))::int`,
      pickups: sql<number>`count(*) filter (where ${hubActivityLog.entityType} = 'pickup_job' or ${hubActivityLog.action} like 'booking_request.assign%')::int`,
      lastActiveAt: sql<string | null>`max(${hubActivityLog.createdAt})`,
    })
    .from(hubActivityLog)
    .where(and(...conditions))
    .groupBy(hubActivityLog.actorType, hubActivityLog.actorId);
  return rows as HubActorProgress[];
}
