// Hub staff profiles (people who work at a Hub store counter, picked after the Hub
// account signs in and unlocked with a PIN) plus the activity log that records who
// did what. Kept free of imports from ./schema so schema.ts can re-export it.
import { sql } from "drizzle-orm";
import { pgTable, varchar, text, integer, timestamp, jsonb, index } from "drizzle-orm/pg-core";

export const hubStaffProfiles = pgTable("hub_staff_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull(),
  branchId: varchar("branch_id").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 255 }),
  role: varchar("role", { length: 40 }).notNull().default("counter"),
  roleTitle: varchar("role_title", { length: 80 }),
  permissions: jsonb("permissions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  pinHash: varchar("pin_hash", { length: 255 }),
  pinSetAt: timestamp("pin_set_at"),
  pinFailedAttempts: integer("pin_failed_attempts").notNull().default(0),
  pinLockedUntil: timestamp("pin_locked_until"),
  sessionVersion: integer("session_version").notNull().default(1),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  lastActiveAt: timestamp("last_active_at"),
  createdByName: varchar("created_by_name", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_hub_staff_profiles_branch").on(table.branchId, table.status),
  index("idx_hub_staff_profiles_office").on(table.officeId),
]);

export const hubActivityLog = pgTable("hub_activity_log", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull(),
  branchId: varchar("branch_id"),
  /** staff | pickup_partner | hub_account | command_admin */
  actorType: varchar("actor_type", { length: 20 }).notNull(),
  actorId: varchar("actor_id"),
  actorName: varchar("actor_name", { length: 160 }).notNull(),
  accountUserId: varchar("account_user_id"),
  action: varchar("action", { length: 80 }).notNull(),
  entityType: varchar("entity_type", { length: 40 }),
  entityId: varchar("entity_id", { length: 80 }),
  entityLabel: varchar("entity_label", { length: 120 }),
  summary: text("summary").notNull(),
  method: varchar("method", { length: 8 }),
  path: varchar("path", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_hub_activity_office_time").on(table.officeId, table.createdAt),
  index("idx_hub_activity_branch_time").on(table.branchId, table.createdAt),
  index("idx_hub_activity_actor").on(table.actorId, table.createdAt),
  index("idx_hub_activity_entity").on(table.entityId),
]);

export type HubStaffProfile = typeof hubStaffProfiles.$inferSelect;
export type HubActivity = typeof hubActivityLog.$inferSelect;
export type HubActorType = "staff" | "pickup_partner" | "hub_account" | "command_admin";

/** Staff profile as sent to the browser (never includes the PIN hash). */
export type PublicHubStaffProfile = Omit<HubStaffProfile, "pinHash" | "sessionVersion"> & {
  hasPin: boolean;
  locked: boolean;
};

/* -------------------------------------------------------------------------- */
/* Permissions                                                                 */
/* -------------------------------------------------------------------------- */

export const HUB_PERMISSIONS = [
  { key: "dashboard", label: "Dashboard", description: "See the store dashboard and charts." },
  { key: "bookings", label: "Bookings", description: "Create bookings, use the rate estimator and assistant." },
  { key: "shipments", label: "Shipments", description: "View shipments and update their status." },
  { key: "invoices", label: "Invoices & quotations", description: "Create and edit invoices and quotations." },
  { key: "enquiries", label: "Enquiries", description: "Handle customer enquiries and booking requests." },
  { key: "customers", label: "Customers", description: "Add and edit customers." },
  { key: "reports", label: "Reports", description: "Open revenue and shipment reports." },
  { key: "pickups", label: "Pickups & fuel", description: "Manage pickup partners, live tracking and fuel claims." },
  { key: "staff", label: "Staff & activity", description: "Add staff, set roles and PINs, see everyone's activity." },
  { key: "settings", label: "Store settings", description: "Change store details and integrations." },
] as const;

export type HubPermission = (typeof HUB_PERMISSIONS)[number]["key"];
export const ALL_HUB_PERMISSIONS = HUB_PERMISSIONS.map((p) => p.key) as HubPermission[];

export const HUB_STAFF_ROLES: Array<{
  key: string;
  label: string;
  description: string;
  permissions: HubPermission[];
}> = [
  {
    key: "store_admin",
    label: "Store admin",
    description: "Full access, including staff, PINs and settings.",
    permissions: [...ALL_HUB_PERMISSIONS],
  },
  {
    key: "counter",
    label: "Counter staff",
    description: "Books parcels, updates shipments, handles customers.",
    permissions: ["dashboard", "bookings", "shipments", "customers", "enquiries", "invoices"],
  },
  {
    key: "accounts",
    label: "Accounts",
    description: "Invoices, quotations and reports.",
    permissions: ["dashboard", "invoices", "customers", "reports", "shipments"],
  },
  {
    key: "pickup_coordinator",
    label: "Pickup coordinator",
    description: "Assigns pickups, tracks partners, reviews fuel.",
    permissions: ["dashboard", "enquiries", "pickups", "shipments"],
  },
  {
    key: "viewer",
    label: "View only",
    description: "Can look at shipments and the dashboard.",
    permissions: ["dashboard", "shipments"],
  },
  {
    key: "custom",
    label: "Custom",
    description: "Pick exactly which pages this person can use.",
    permissions: [],
  },
];

export function hubRoleLabel(role: string, roleTitle?: string | null) {
  if (roleTitle?.trim()) return roleTitle.trim();
  return HUB_STAFF_ROLES.find((r) => r.key === role)?.label || "Staff";
}

export function normalizeHubPermissions(values: unknown): HubPermission[] {
  if (!Array.isArray(values)) return [];
  const allowed = new Set<string>(ALL_HUB_PERMISSIONS);
  return Array.from(new Set(values.filter((v): v is HubPermission => typeof v === "string" && allowed.has(v))));
}

/** Which permission opens a Hub page. `null` = always allowed. */
export function hubPermissionForPage(pathname: string): HubPermission[] | null {
  const path = pathname.split("?")[0];
  if (path === "/" || path.startsWith("/dashboard")) return ["dashboard"];
  if (path.startsWith("/bookings") || path.startsWith("/rate-calculator") || path.startsWith("/bot-assistant")) {
    return ["bookings"];
  }
  if (path.startsWith("/world-first")) return ["bookings"];
  if (path.startsWith("/shipments")) return ["shipments", "bookings"];
  if (path.startsWith("/invoices") || path.startsWith("/documents") || path.startsWith("/quotations")) {
    return ["invoices"];
  }
  if (path.startsWith("/enquiries") || path.startsWith("/booking-requests")) return ["enquiries"];
  if (path.startsWith("/customers")) return ["customers"];
  if (path.startsWith("/reports")) return ["reports"];
  if (path.startsWith("/staff")) return ["staff", "pickups"];
  if (path.startsWith("/hub-settings")) return ["settings"];
  return null;
}

/**
 * Which permission a Hub API change (POST/PATCH/PUT/DELETE) needs. Any one of the
 * listed permissions is enough. `null` = not restricted (still logged).
 * Reads are not restricted here: pages share many read endpoints.
 */
export function hubPermissionForApiChange(path: string): HubPermission[] | null {
  const p = path.split("?")[0];
  const starts = (prefix: string) => p === prefix || p.startsWith(`${prefix}/`);
  if (starts("/api/hub-staff/profiles") || starts("/api/staff-members")) return ["staff"];
  if (/^\/api\/booking-requests\/[^/]+\/assign-partner$/.test(p)) return ["enquiries", "pickups", "bookings"];
  if (starts("/api/pickup-partners") || starts("/api/pickup-fuel")) return ["pickups"];
  if (starts("/api/shipments")) return ["bookings", "shipments"];
  if (starts("/api/booking-camera-drafts")) return ["bookings"];
  if (starts("/api/booking-requests")) return ["enquiries", "bookings"];
  if (starts("/api/customers")) return ["customers", "bookings", "invoices"];
  if (starts("/api/quotations") || starts("/api/consolidated-invoices") || starts("/api/invoices")) {
    return ["invoices"];
  }
  if (
    starts("/api/branches") ||
    starts("/api/office") ||
    starts("/api/whatsapp/settings") ||
    starts("/api/whatsapp/connection") ||
    starts("/api/whatsapp/templates") ||
    starts("/api/demo-data")
  ) {
    return ["settings"];
  }
  return null;
}

export function hubProfileCan(permissions: readonly string[] | null | undefined, needed: readonly string[] | null) {
  if (!needed) return true;
  if (!permissions) return false;
  return needed.some((key) => permissions.includes(key));
}

export const HUB_ACTOR_LABELS: Record<HubActorType, string> = {
  staff: "Staff",
  pickup_partner: "Pickup partner",
  hub_account: "Hub account",
  command_admin: "Command admin",
};
