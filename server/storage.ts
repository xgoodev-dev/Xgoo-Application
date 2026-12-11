import { ensureEnquiryFollowUpColumns } from "./enquiry-follow-ups";
import {
  offices,
  branches,
  officeMembers,
  branchServiceAreas,
  customers,
  courierPartners,
  tariffVersions,
  tariffRateRows,
  shipments,
  payments,
  invoices,
  invoiceItems,
  quotations,
  bookingRequests,
  customerUsers,
  customerSessions,
  customerAddresses,
  customerPushTokens,
  customerNotifications,
  bookingJobs,
  bookingEvents,
  pickupPartners,
  pickupPartnerSessions,
  pickupPartnerPushTokens,
  pickupJobs,
  type Office,
  type InsertOffice,
  type Branch,
  type InsertBranch,
  type OfficeMember,
  type InsertOfficeMember,
  type BranchServiceArea,
  type InsertBranchServiceArea,
  type BranchWithServiceAreas,
  type Customer,
  type InsertCustomer,
  type CourierPartner,
  type InsertCourierPartner,
  type TariffVersion,
  type InsertTariffVersion,
  type TariffRateRow,
  type InsertTariffRateRow,
  type Shipment,
  type InsertShipment,
  type Payment,
  type InsertPayment,
  type Invoice,
  type InsertInvoice,
  type Quotation,
  type InsertQuotation,
  type BookingRequest,
  type InsertBookingRequest,
  type CustomerUser,
  type InsertCustomerUser,
  type CustomerAddress,
  type InsertCustomerAddress,
  type CustomerSession,
  type InsertCustomerSession,
  type CustomerPushToken,
  type CustomerNotification,
  type InsertCustomerNotification,
  type BookingJob,
  type InsertBookingJob,
  type BookingEvent,
  type InsertBookingEvent,
  type PickupPartner,
  type InsertPickupPartner,
  type PickupPartnerSession,
  type InsertPickupPartnerSession,
  type PickupPartnerPushToken,
  type PickupJob,
  type InsertPickupJob,
  type ShipmentWithRelations,
  storeRelocationRequests,
  type StoreRelocationRequest,
  type InsertStoreRelocationRequest,
  users,
  type User,
  type UpsertUser,
} from "@shared/schema";
import { db } from "./db";
import { eq, and, or, gte, lte, desc, asc, sql, count, sum, isNotNull, isNull, inArray, ne, ilike, like } from "drizzle-orm";
import { ensureReferralSchema } from "./referral";
import { HUB_BOOKING_COURIERS, matchHubBookingCourier } from "@shared/hub-booking-couriers";
import {
  bookingNumberSequence,
  formatXgooBookingNumber,
  isXgooBookingNumber,
  parseBookingChannel,
  xgooBookingNumberPrefix,
} from "@shared/booking-number";
import {
  priorAnalyticsDateRange,
  type AnalyticsImportSource,
  type AnalyticsShipmentType,
  type DashboardStatsPayload,
} from "@shared/analytics-date-range";

export type ShipmentAnalyticsFilters = {
  from: string;
  to: string;
  partnerId?: string | null;
  shipmentType?: AnalyticsShipmentType | null;
  importSource?: AnalyticsImportSource | null;
};

const SUPER_ADMIN_EMAIL = (
  process.env.XGOO_SUPER_ADMIN_EMAIL || "xgoo.express@gmail.com"
).toLowerCase();

function likeContainsPattern(query: string): string | null {
  const q = query.trim().replace(/[%_\\]/g, "");
  if (q.length < 2) return null;
  return `%${q}%`;
}

function shipmentTrackingMatch(trackingNumber: string) {
  const q = trackingNumber.trim().replace(/[%_\\]/g, "");
  return or(
    ilike(shipments.bookingNumber, q),
    ilike(shipments.awbNumber, q),
    ilike(shipments.externalAwb, q),
    ilike(shipments.xgooOrderId, q),
    ilike(shipments.channelOrderId, q),
  );
}

function parseDayBounds(from: string, to: string) {
  const fromDate = new Date(`${from}T00:00:00`);
  const toDate = new Date(`${to}T00:00:00`);
  toDate.setHours(23, 59, 59, 999);
  return { fromDate, toDate };
}

function shipmentAnalyticsConditions(filters?: {
  partnerId?: string | null;
  shipmentType?: AnalyticsShipmentType | null;
  importSource?: AnalyticsImportSource | null;
  excludeCancelled?: boolean;
}) {
  const parts = [];
  if (filters?.partnerId) parts.push(eq(shipments.courierPartnerId, filters.partnerId));
  if (filters?.shipmentType) parts.push(eq(shipments.shipmentType, filters.shipmentType));
  if (filters?.importSource) parts.push(eq(shipments.importSource, filters.importSource));
  if (filters?.excludeCancelled) parts.push(ne(shipments.status, "cancelled"));
  return parts;
}

function moneyRatio(total: string | null | undefined, count: number): string {
  const n = parseFloat(total || "0");
  if (!Number.isFinite(n) || count <= 0) return "0";
  return (n / count).toFixed(2);
}

/** undefined = Command (all stores); null = Hub with no store (empty); string = that Hub only. */
function officeAndStore(
  officeColumn: Parameters<typeof eq>[0],
  officeId: string,
  storeColumn: Parameters<typeof eq>[0],
  storeId?: string | null,
) {
  if (storeId === null) return and(eq(officeColumn, officeId), sql`false`);
  if (storeId) return and(eq(officeColumn, officeId), eq(storeColumn, storeId));
  return eq(officeColumn, officeId);
}

let customerIntakeColumnsReady: Promise<void> | null = null;
let customerAccountTypeReady: Promise<void> | null = null;
let bookingPackageColumnsReady: Promise<void> | null = null;
let xgooOrderIdColumnsReady: Promise<void> | null = null;
let hubServiceAreaColumnsReady: Promise<void> | null = null;
let hubBookingColumnsReady: Promise<void> | null = null;
let storeRelocationTableReady: Promise<void> | null = null;
let bookingNumberSequenceTableReady: Promise<void> | null = null;
let invoiceColumnsReady: Promise<void> | null = null;

function ensureCustomerIntakeColumns() {
  if (!customerIntakeColumnsReady) {
    customerIntakeColumnsReady = db.execute(sql`
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS service_opted varchar(50);
    `).then(async () => {
      await db.execute(sql`
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS lead_from varchar(50);
      `);
      await db.execute(sql`
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS service_request_method varchar(50);
      `);
      await db.execute(sql`
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS branch_id varchar;
      `);
    });
  }
  return customerIntakeColumnsReady;
}

async function ensureCustomerUserSchema() {
  await ensureCustomerAccountTypeColumn();
  await ensureReferralSchema();
}

export function ensureCustomerAccountTypeColumn() {
  if (!customerAccountTypeReady) {
    customerAccountTypeReady = db.execute(sql`
      ALTER TABLE customer_users
      ADD COLUMN IF NOT EXISTS google_id varchar(255)
    `).then(async () => {
      await db.execute(sql`
        ALTER TABLE customer_users ALTER COLUMN phone DROP NOT NULL
      `);
      await db.execute(sql`
        ALTER TABLE customer_users
        ADD COLUMN IF NOT EXISTS account_type varchar(20) NOT NULL DEFAULT 'individual'
      `);
      await db.execute(sql`
        ALTER TABLE customer_users ALTER COLUMN account_type SET DEFAULT 'individual'
      `);
    });
  }
  return customerAccountTypeReady;
}

let usersAuthColumnsReady: Promise<void> | null = null;
export function ensureUsersAuthColumns() {
  if (!usersAuthColumnsReady) {
    usersAuthColumnsReady = db.execute(sql`
      CREATE TABLE IF NOT EXISTS users (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar UNIQUE,
        first_name varchar,
        last_name varchar,
        profile_image_url varchar,
        password_hash varchar(255),
        google_id varchar(255),
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now()
      )
    `).then(async () => {
      await db.execute(sql`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash varchar(255);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id varchar(255);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name varchar;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name varchar;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_url varchar;
        CREATE INDEX IF NOT EXISTS idx_users_google ON users (google_id);
      `);
    });
  }
  return usersAuthColumnsReady;
}

export function ensureBookingPackageColumns() {
  if (!bookingPackageColumnsReady) {
    bookingPackageColumnsReady = db.execute(sql`
      ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS package_length decimal(10, 2)
    `).then(async () => {
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS package_width decimal(10, 2)
      `);
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS package_height decimal(10, 2)
      `);
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS package_items text[]
      `);
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS sender_address_line2 text;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS receiver_address_line2 text;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_address_line2 text;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_address_line2 text;
        ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS address_line2 text;
      `);
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS staff_notes text;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS agreed_price decimal(12, 2);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS needed_by varchar(60);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_status varchar(20);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_sent_at timestamp;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_error text;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_staff_id varchar;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_staff_name varchar(160);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_at timestamp;
      `);
      await ensureEnquiryFollowUpColumns();
    });
  }
  return bookingPackageColumnsReady;
}

export function ensureHubBookingColumns() {
  if (!hubBookingColumnsReady) {
    hubBookingColumnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS shipment_type varchar(30) NOT NULL DEFAULT 'domestic';
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_country varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pickup_location_name varchar(500);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS channel_order_id varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS order_date varchar(10);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_email varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_alternate_phone varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_landmark text;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_country varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_contact_name varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_email varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_alternate_phone varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_landmark text;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_country varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_contact_name varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS products jsonb;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS packages jsonb;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS order_payment_type varchar(20) NOT NULL DEFAULT 'prepaid';
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS collectable_amount decimal(12, 2);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS shipping_charges decimal(12, 2);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS giftwrap_charges decimal(12, 2);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS transaction_charges decimal(12, 2);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS reseller_name varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_product varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_vendor varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_service varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_code varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_code varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS customs_document_type varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS inco_terms varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS invoice_number varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS invoice_date varchar(10);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS currency varchar(10);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS gstin varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS iec varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ioss varchar(40);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS eori varchar(40);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS shipment_purpose varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS content_category varchar(20) NOT NULL DEFAULT 'general';
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS external_awb varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_sync_status varchar(20) NOT NULL DEFAULT 'pending';
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_sync_error text;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_synced_at timestamp;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS import_source varchar(30) NOT NULL DEFAULT 'hub';
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS is_demo boolean DEFAULT false;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS booked_by_customer_id varchar REFERENCES customers(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS idx_shipments_booked_by_customer ON shipments (booked_by_customer_id);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_customer_id varchar REFERENCES customers(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS idx_shipments_receiver_customer ON shipments (receiver_customer_id);
      `);
    })().catch((error) => {
      hubBookingColumnsReady = null;
      throw error;
    });
  }
  return hubBookingColumnsReady;
}

export function ensureHubServiceAreaColumns() {
  if (!hubServiceAreaColumnsReady) {
    hubServiceAreaColumnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE branches ADD COLUMN IF NOT EXISTS lat numeric(10, 7)
      `);
      await db.execute(sql`
        ALTER TABLE branches ADD COLUMN IF NOT EXISTS lng numeric(10, 7)
      `);
      await db.execute(sql`
        ALTER TABLE branches ADD COLUMN IF NOT EXISTS service_radius_km numeric(8, 2) DEFAULT 13
      `);
      await db.execute(sql`
        UPDATE branches SET service_radius_km = 13 WHERE service_radius_km IS NULL
      `);
    })().catch((error) => {
      hubServiceAreaColumnsReady = null;
      throw error;
    });
  }
  return hubServiceAreaColumnsReady;
}

export function ensureStoreRelocationTable() {
  if (!storeRelocationTableReady) {
    storeRelocationTableReady = db.execute(sql`
      CREATE TABLE IF NOT EXISTS store_relocation_requests (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        office_id varchar NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
        branch_id varchar NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
        requested_by_user_id varchar NOT NULL,
        requested_by_name varchar(255),
        reason text,
        proposed_address text,
        proposed_city varchar(100),
        proposed_state varchar(100),
        proposed_pincode varchar(10),
        proposed_lat numeric(10, 7),
        proposed_lng numeric(10, 7),
        status varchar(20) NOT NULL DEFAULT 'pending',
        reviewed_by_user_id varchar,
        reviewed_at timestamp,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now()
      )
    `).then(async () => {
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_relocation_office ON store_relocation_requests (office_id)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_relocation_branch ON store_relocation_requests (branch_id)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_relocation_status ON store_relocation_requests (status)`);
    }).catch((error) => {
      storeRelocationTableReady = null;
      throw error;
    });
  }
  return storeRelocationTableReady;
}

/** Consolidated invoices — same SQL as docs/migrations/2026-12-07-consolidated-invoices.sql. */
export function ensureInvoiceColumns() {
  if (!invoiceColumnsReady) {
    invoiceColumnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE invoices ALTER COLUMN shipment_id DROP NOT NULL;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_type varchar(20) NOT NULL DEFAULT 'shipment';
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS office_id varchar REFERENCES offices(id);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS branch_id varchar;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id varchar REFERENCES customers(id) ON DELETE SET NULL;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bill_to jsonb;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_start timestamp;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_end timestamp;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'issued';
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes text;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_id varchar;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_at timestamp DEFAULT now();
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_mode varchar(10);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_value decimal(12, 2);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_amount decimal(12, 2) DEFAULT 0;
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS gst_mode varchar(10);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS supply_type varchar(20) DEFAULT 'regular';
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS lut_number varchar(60);
        ALTER TABLE invoices ADD COLUMN IF NOT EXISTS gst_value decimal(12, 2);
        CREATE INDEX IF NOT EXISTS idx_invoices_office_type ON invoices (office_id, invoice_type);
        CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices (customer_id);
        CREATE TABLE IF NOT EXISTS invoice_items (
          id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          invoice_id varchar NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
          shipment_id varchar NOT NULL REFERENCES shipments(id),
          position integer NOT NULL DEFAULT 0,
          booking_number varchar(50) NOT NULL,
          awb_number varchar(100),
          shipped_at timestamp,
          origin varchar(255),
          destination varchar(255),
          receiver_name varchar(255),
          weight decimal(10, 2),
          subtotal decimal(12, 2) NOT NULL DEFAULT 0,
          gst_amount decimal(12, 2) NOT NULL DEFAULT 0,
          total_amount decimal(12, 2) NOT NULL DEFAULT 0,
          is_void boolean NOT NULL DEFAULT false,
          created_at timestamp DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items (invoice_id);
        CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_items_active_shipment
          ON invoice_items (shipment_id) WHERE is_void = false;
      `);
    })().catch((error) => {
      invoiceColumnsReady = null;
      throw error;
    });
  }
  return invoiceColumnsReady;
}

export function ensureBookingNumberSequenceTable() {
  if (!bookingNumberSequenceTableReady) {
    bookingNumberSequenceTableReady = db.execute(sql`
      CREATE TABLE IF NOT EXISTS booking_number_sequences (
        prefix varchar(32) PRIMARY KEY,
        next_seq integer NOT NULL DEFAULT 1,
        updated_at timestamp DEFAULT now()
      )
    `).catch((error) => {
      bookingNumberSequenceTableReady = null;
      throw error;
    });
  }
  return bookingNumberSequenceTableReady;
}

function returningSeq(result: unknown): number {
  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: Array<Record<string, unknown>> })?.rows || []);
  const row = rows[0] || {};
  return Number(row.next_seq ?? row.nextSeq ?? 0);
}

export function ensureXgooOrderIdColumns() {
  if (!xgooOrderIdColumnsReady) {
    xgooOrderIdColumnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE business_orders ADD COLUMN IF NOT EXISTS xgoo_order_id varchar(32)
      `);
      await db.execute(sql`
        ALTER TABLE business_daily_jobs ADD COLUMN IF NOT EXISTS xgoo_order_id varchar(32)
      `);
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS xgoo_order_id varchar(32)
      `);
      await db.execute(sql`
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS xgoo_order_id varchar(32)
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_business_orders_xgoo_order_id
        ON business_orders (xgoo_order_id)
        WHERE xgoo_order_id IS NOT NULL
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_booking_requests_xgoo_order_id
        ON booking_requests (xgoo_order_id)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_shipments_xgoo_order_id
        ON shipments (xgoo_order_id)
      `);
    })().catch((error) => {
      xgooOrderIdColumnsReady = null;
      throw error;
    });
  }
  return xgooOrderIdColumnsReady;
}
import { randomUUID } from "crypto";
import { distanceKm, geocodeIndianPincode, normalizePincode } from "./geocode";
import { buildQuote, applyMargin, chargeableWeight, resolveBilledWeight, type PricingQuoteInput, type PricingQuoteResult } from "@shared/pricing";
import { isDelhiveryPartner } from "@shared/delhivery";
import { getDelhiveryConfigFromEnv, getDelhiveryTat } from "./integrations/delhivery";
import { quoteDelhiveryFreight } from "./integrations/delhivery-rate";

async function tryDelhiveryLiveQuote(
  partner: CourierPartner,
  input: PricingQuoteInput,
): Promise<PricingQuoteResult | null> {
  if (!isDelhiveryPartner(partner.code, partner.name)) return null;

  const originPin = (input.senderPincode ?? "").trim();
  const destPin = (input.receiverPincode ?? "").trim();
  if (!/^\d{6}$/.test(originPin) || !/^\d{6}$/.test(destPin)) return null;

  const config = getDelhiveryConfigFromEnv();
  if (!config) return null;

  const weightInfo = chargeableWeight(
    input.weight,
    input.length,
    input.width,
    input.height,
    input.volumetricWeight,
  );
  const billedWeight = Math.round(weightInfo.chargeable * 1000) / 1000;
  const cgm = Math.max(1, Math.round(billedWeight * 1000));

  try {
    const cost = await quoteDelhiveryFreight({
      originPin,
      destPin,
      chargeableGrams: cgm,
      express: input.serviceType === "air",
      lengthCm: input.length,
      widthCm: input.width,
      heightCm: input.height,
      packageType: input.packageType === "document" ? "document" : "package",
    });

    let transitDays: number | null = null;
    try {
      const tatResult = await getDelhiveryTat(config, {
        originPin,
        destPin,
        mot: input.serviceType === "air" ? "E" : "S",
        pdt: "B2C",
      });
      if (tatResult.tat > 0) {
        transitDays = tatResult.tat;
      }
    } catch {
      // TAT lookup failure is non-fatal for pricing quote
    }

    const margin = applyMargin(cost.totalAmount, partner);
    return {
      courierPartnerId: partner.id,
      serviceType: input.serviceType,
      chargeableWeight: weightInfo.chargeable,
      billedWeight,
      actualWeight: weightInfo.actual,
      volumetricWeight: weightInfo.volumetric,
      tariffAmount: cost.totalAmount,
      ...margin,
      transitDays,
      source: "api",
      message: transitDays
        ? `Live Delhivery API rate (~${transitDays} days) from ${originPin} to ${destPin}`
        : `Live Delhivery API rate from ${originPin} to ${destPin}`,
    };
  } catch (error) {
    console.warn(`[storage] Delhivery live quote failed for ${originPin} -> ${destPin}:`, error);
    return null;
  }
}

export interface IStorage {
  // User operations
  getUserById(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByGoogleId(googleId: string): Promise<User | undefined>;
  createUser(user: UpsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<UpsertUser>): Promise<User | undefined>;

  // Office operations
  getOfficeByUserId(userId: string): Promise<Office | undefined>;
  createOffice(office: InsertOffice): Promise<Office>;
  updateOffice(id: string, office: Partial<InsertOffice>): Promise<Office | undefined>;
  backfillPublicSlugs(): Promise<void>;
  getOfficeMemberByUserId(userId: string): Promise<OfficeMember | undefined>;
  getOfficeMembersByOffice(officeId: string): Promise<OfficeMember[]>;
  upsertOfficeMember(member: InsertOfficeMember): Promise<OfficeMember>;
  updateOfficeMember(
    id: string,
    officeId: string,
    data: Partial<InsertOfficeMember>,
  ): Promise<OfficeMember | undefined>;
  deleteOfficeMember(id: string, officeId: string): Promise<boolean>;

  // Branch operations
  getBranchesByOffice(officeId: string): Promise<BranchWithServiceAreas[]>;
  getBranch(id: string): Promise<BranchWithServiceAreas | undefined>;
  createBranch(branch: InsertBranch): Promise<Branch>;
  updateBranch(id: string, branch: Partial<InsertBranch>): Promise<Branch | undefined>;
  deleteBranch(id: string): Promise<boolean>;
  createBranchServiceArea(area: InsertBranchServiceArea): Promise<BranchServiceArea>;
  updateBranchServiceArea(id: string, area: Partial<InsertBranchServiceArea>): Promise<BranchServiceArea | undefined>;
  deleteBranchServiceArea(id: string): Promise<boolean>;
  ensureDefaultBranchForOffice(office: Office): Promise<Branch>;
  backfillBranches(): Promise<void>;
  createRelocationRequest(request: InsertStoreRelocationRequest): Promise<StoreRelocationRequest>;
  getOpenRelocationRequest(branchId: string): Promise<StoreRelocationRequest | undefined>;
  getRelocationRequest(id: string): Promise<StoreRelocationRequest | undefined>;
  listRelocationRequests(officeId: string, status?: string): Promise<StoreRelocationRequest[]>;
  updateRelocationRequest(
    id: string,
    data: Partial<StoreRelocationRequest>,
  ): Promise<StoreRelocationRequest | undefined>;
  findBranchForPickup(
    officeId: string,
    options: { pincode?: string | null; lat?: number | null; lng?: number | null },
  ): Promise<Branch | undefined>;

  // Customer operations
  getCustomersByOffice(officeId: string, branchId?: string | null): Promise<Customer[]>;
  upsertOfficeCustomer(
    officeId: string,
    branchId: string | null | undefined,
    data: {
      name: string;
      phone: string;
      email?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      pincode?: string | null;
      gstNumber?: string | null;
    },
  ): Promise<Customer>;
  getCustomer(id: string): Promise<Customer | undefined>;
  createCustomer(customer: InsertCustomer): Promise<Customer>;
  updateCustomer(id: string, customer: Partial<InsertCustomer>): Promise<Customer | undefined>;
  deleteCustomer(id: string): Promise<boolean>;

  // Courier Partner operations
  getPartnersByOffice(officeId: string): Promise<CourierPartner[]>;
  ensureHubBookingPartners(officeId: string): Promise<CourierPartner[]>;
  getPartner(id: string): Promise<CourierPartner | undefined>;
  createPartner(partner: InsertCourierPartner): Promise<CourierPartner>;
  updatePartner(id: string, partner: Partial<InsertCourierPartner>): Promise<CourierPartner | undefined>;
  deletePartner(id: string): Promise<boolean>;

  // Tariff & pricing
  getTariffVersionsByOffice(officeId: string): Promise<(TariffVersion & { partnerName?: string | null })[]>;
  getTariffVersion(id: string): Promise<TariffVersion | undefined>;
  createTariffVersion(version: InsertTariffVersion): Promise<TariffVersion>;
  updateTariffVersion(id: string, data: Partial<InsertTariffVersion>): Promise<TariffVersion | undefined>;
  deleteTariffVersion(id: string): Promise<boolean>;
  activateTariffVersion(id: string, officeId: string): Promise<TariffVersion | undefined>;
  insertTariffRateRows(rows: InsertTariffRateRow[]): Promise<number>;
  getActiveTariffRows(officeId: string, courierPartnerId: string): Promise<TariffRateRow[]>;
  getTariffRateRowsByVersion(tariffVersionId: string): Promise<TariffRateRow[]>;
  getTariffRateRowsEnriched(tariffVersionId: string): Promise<Array<TariffRateRow & { partnerName: string; partnerCode: string }>>;
  getConsolidatedRateCard(officeId: string): Promise<{
    versions: Array<TariffVersion & { partnerName?: string | null }>;
    rows: Array<TariffRateRow & { partnerName: string; partnerCode: string }>;
  }>;
  getTariffRateRow(id: string): Promise<TariffRateRow | undefined>;
  updateTariffRateRow(id: string, data: Partial<InsertTariffRateRow>): Promise<TariffRateRow | undefined>;
  deleteTariffRateRows(ids: string[]): Promise<number>;
  bulkSaveTariffRows(
    versionId: string,
    officeId: string,
    rows: Array<Partial<InsertTariffRateRow> & { id?: string }>,
    userId?: string,
  ): Promise<{ created: number; updated: number }>;
  compareTariffVersions(
    versionAId: string,
    versionBId: string,
  ): Promise<Array<{ weight: string; oldPrice: number; newPrice: number; diff: number; pctDiff: number }>>;
  archiveTariffVersion(id: string, officeId: string): Promise<TariffVersion | undefined>;
  quotePrice(officeId: string, input: PricingQuoteInput): Promise<PricingQuoteResult | null>;
  quoteAllPartners(
    officeId: string,
    input: Omit<PricingQuoteInput, "courierPartnerId">,
  ): Promise<Array<PricingQuoteResult & { partnerName: string; partnerCode: string }>>;

  // Shipment operations
  getShipmentsByOffice(officeId: string, branchId?: string | null): Promise<ShipmentWithRelations[]>;
  searchShipments(officeId: string, query: string, branchId?: string | null): Promise<ShipmentWithRelations[]>;
  searchBookingRequests(officeId: string, query: string, branchId?: string | null): Promise<BookingRequest[]>;
  getShipment(id: string): Promise<ShipmentWithRelations | undefined>;
  allocateBookingNumber(input: {
    channel?: string | null;
    shipmentType?: string | null;
    partnerCode?: string | null;
    partnerName?: string | null;
  }): Promise<string>;
  createShipment(
    shipment: InsertShipment,
    preferredBookingNumber?: string | null,
    channel?: string | null,
  ): Promise<Shipment>;
  updateShipmentStatus(id: string, status: string): Promise<Shipment | undefined>;
  /** Sets or clears the shipper (From) customer link; address fields and amounts stay as they are. */
  setShipmentBookedByCustomer(id: string, customerId: string | null): Promise<Shipment | undefined>;
  /** Sets or clears the consignee (To) customer link. */
  setShipmentReceiverCustomer(id: string, customerId: string | null): Promise<Shipment | undefined>;
  findOfficeCustomerByPhone(officeId: string, branchId: string | null | undefined, phone: string): Promise<Customer | undefined>;
  /** Shipment counts per customer across shipper + consignee links. */
  getBookedByCustomerShipmentCounts(officeId: string, branchId?: string | null): Promise<Record<string, number>>;
  /** Upsert shipper + consignee from shipment party fields and link both IDs. */
  linkShipmentPartyCustomers(
    shipmentId: string,
    officeId: string,
    branchId: string | null | undefined,
    parties: {
      shipper?: {
        name: string;
        phone: string;
        email?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        pincode?: string | null;
        gstNumber?: string | null;
        customerType?: "walk_in" | "business";
      } | null;
      consignee?: {
        name: string;
        phone: string;
        email?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        pincode?: string | null;
        gstNumber?: string | null;
        customerType?: "walk_in" | "business";
      } | null;
    },
  ): Promise<ShipmentWithRelations | undefined>;
  updateShipmentPartnerSync(
    id: string,
    data: {
      partnerSyncStatus?: string;
      externalAwb?: string | null;
      awbNumber?: string | null;
      partnerSyncError?: string | null;
      partnerSyncedAt?: Date | null;
    },
  ): Promise<Shipment | undefined>;
  updateShipmentImport(id: string, data: Partial<InsertShipment>): Promise<Shipment | undefined>;
  getOffice(id: string): Promise<Office | undefined>;

  getLatestBookingJob(shipmentId: string): Promise<BookingJob | undefined>;
  createBookingJob(job: InsertBookingJob): Promise<BookingJob>;
  updateBookingJob(id: string, data: Partial<BookingJob>): Promise<BookingJob | undefined>;
  addBookingEvent(event: InsertBookingEvent): Promise<BookingEvent>;
  getBookingEvents(jobId: string): Promise<BookingEvent[]>;

  // Payment operations
  createPayment(payment: InsertPayment): Promise<Payment>;
  getPaymentByShipment(shipmentId: string): Promise<Payment | undefined>;
  getPaymentByQuotation(quotationId: string): Promise<Payment | undefined>;
  getLatestQuotationForBooking(bookingRequestId: string): Promise<Quotation | undefined>;

  // Invoice operations
  createInvoice(invoice: InsertInvoice): Promise<Invoice>;
  getInvoiceByShipment(shipmentId: string): Promise<Invoice | undefined>;

  // Quotation operations
  getQuotationsByOffice(officeId: string): Promise<Quotation[]>;
  getQuotation(id: string): Promise<Quotation | undefined>;
  createQuotation(quotation: InsertQuotation): Promise<Quotation>;
  updateQuotation(id: string, quotation: Partial<InsertQuotation>): Promise<Quotation | undefined>;
  deleteQuotation(id: string): Promise<boolean>;

  // Booking Request operations
  getBookingRequestsByOffice(officeId: string, branchId?: string | null): Promise<BookingRequest[]>;
  getBookingRequest(id: string): Promise<BookingRequest | undefined>;
  createBookingRequest(request: InsertBookingRequest): Promise<BookingRequest>;
  updateBookingRequestStatus(id: string, status: string, convertedShipmentId?: string): Promise<BookingRequest | undefined>;
  deleteBookingRequests(officeId: string, ids: string[]): Promise<number>;
  getShipmentForBookingRequest(request: BookingRequest): Promise<Shipment | undefined>;
  getBookingRequestByShipmentId(shipmentId: string): Promise<BookingRequest | undefined>;

  // Customer User operations
  getCustomerUserByPhone(officeId: string, phone: string, accountType?: string): Promise<CustomerUser | undefined>;
  getCustomerUserByEmail(officeId: string, email: string, accountType?: string): Promise<CustomerUser | undefined>;
  getCustomerUserByGoogleId(officeId: string, googleId: string, accountType?: string): Promise<CustomerUser | undefined>;
  getCustomerUser(id: string): Promise<CustomerUser | undefined>;
  createCustomerUser(user: InsertCustomerUser): Promise<CustomerUser>;
  updateCustomerUser(id: string, data: Partial<InsertCustomerUser>): Promise<CustomerUser | undefined>;

  // Customer Session operations
  createCustomerSession(session: InsertCustomerSession): Promise<CustomerSession>;
  getCustomerSessionByToken(token: string): Promise<CustomerSession | undefined>;
  deleteCustomerSession(token: string): Promise<boolean>;
  deleteExpiredSessions(): Promise<void>;
  upsertCustomerPushToken(
    customerUserId: string,
    token: string,
    platform: string,
  ): Promise<CustomerPushToken>;
  getCustomerPushTokens(customerUserId: string): Promise<CustomerPushToken[]>;
  createCustomerNotification(
    notification: InsertCustomerNotification,
  ): Promise<CustomerNotification>;
  getCustomerNotifications(customerUserId: string): Promise<CustomerNotification[]>;
  markCustomerNotificationsRead(customerUserId: string, id?: string): Promise<void>;

  // Customer booking requests (by customer user)
  getBookingRequestsByCustomerUser(
    customerUserId: string,
    opts?: { officeId?: string; phone?: string | null },
  ): Promise<BookingRequest[]>;

  // Customer saved addresses
  getCustomerAddresses(customerUserId: string): Promise<CustomerAddress[]>;
  createCustomerAddress(address: InsertCustomerAddress): Promise<CustomerAddress>;
  updateCustomerAddress(id: string, customerUserId: string, data: Partial<InsertCustomerAddress>): Promise<CustomerAddress | undefined>;
  deleteCustomerAddress(id: string, customerUserId: string): Promise<boolean>;

  /** Public portal: shipment in this office by booking #, order ID, or AWB */
  getShipmentByOfficeAndTracking(officeId: string, trackingNumber: string): Promise<Shipment | undefined>;
  getShipmentByTracking(trackingNumber: string): Promise<Shipment | undefined>;
  /** Public portal: booking request in this office by request # (e.g. BR...) */
  getBookingRequestByOfficeAndRequestNumber(officeId: string, requestNumber: string): Promise<BookingRequest | undefined>;

  // Office lookup
  getOfficeBySlug(slug: string): Promise<Office | undefined>;
  getDefaultBookingOffice(): Promise<Office | undefined>;

  // Dashboard stats
  getDashboardStats(
    officeId: string,
    branchId?: string | null,
    filters?: ShipmentAnalyticsFilters,
  ): Promise<DashboardStatsPayload>;
  getStoreRevenueSummaries(officeId: string): Promise<Array<{
    id: string;
    name: string;
    city: string | null;
    isActive: boolean | null;
    isPrimary: boolean | null;
    todayBookings: number;
    todayRevenue: string;
    weekBookings: number;
    weekRevenue: string;
    monthBookings: number;
    monthRevenue: string;
  }>>;

  // Reports
  getReportData(
    officeId: string,
    from: string,
    to: string,
    branchId?: string | null,
    filters?: Omit<ShipmentAnalyticsFilters, "from" | "to">,
  ): Promise<{
    dateWise: Array<{ date: string; bookings: number; revenue: string }>;
    customerWise: Array<{ customerId: string; customerName: string; bookings: number; revenue: string }>;
    partnerWise: Array<{ partnerId: string; partnerName: string; bookings: number; revenue: string }>;
    summary: { totalBookings: number; totalRevenue: string; avgBookingValue: string; topPartner: string; topCustomer: string };
  }>;

  // Seed data
  getDemoDataStatus(officeId: string): Promise<{
    hasDemoData: boolean;
    counts: {
      partners: number;
      customers: number;
      shipments: number;
      quotations: number;
      bookingRequests: number;
    };
  }>;
  seedData(officeId: string): Promise<void>;
  clearDemoData(officeId: string): Promise<void>;

  getPickupPartnersByOffice(officeId: string, branchId?: string | null): Promise<PickupPartner[]>;
  getPickupPartner(id: string): Promise<PickupPartner | undefined>;
  getPickupPartnerByPhone(officeId: string, phone: string): Promise<PickupPartner | undefined>;
  createPickupPartner(partner: InsertPickupPartner): Promise<PickupPartner>;
  updatePickupPartner(id: string, data: Partial<InsertPickupPartner>): Promise<PickupPartner | undefined>;
  createPickupPartnerSession(session: InsertPickupPartnerSession): Promise<PickupPartnerSession>;
  getPickupPartnerSessionByToken(token: string): Promise<PickupPartnerSession | undefined>;
  deletePickupPartnerSession(token: string): Promise<boolean>;
  upsertPickupPartnerPushToken(partnerId: string, token: string, platform: string): Promise<PickupPartnerPushToken>;
  getPickupPartnerPushTokens(partnerId: string): Promise<PickupPartnerPushToken[]>;
  getPickupJob(id: string): Promise<PickupJob | undefined>;
  getPickupJobByBookingRequest(bookingRequestId: string): Promise<PickupJob | undefined>;
  getPickupJobsByPartner(partnerId: string): Promise<PickupJob[]>;
  getPickupJobsByOffice(officeId: string, branchId?: string | null): Promise<PickupJob[]>;
  createPickupJob(job: InsertPickupJob): Promise<PickupJob>;
  updatePickupJob(id: string, data: Partial<InsertPickupJob>): Promise<PickupJob | undefined>;
  getQuotationByAcceptToken(token: string): Promise<Quotation | undefined>;
  getPendingQuotationsForCustomer(customerUserId: string): Promise<Quotation[]>;
  getLatestSentQuotationByPhone(officeId: string, phone: string): Promise<Quotation | undefined>;
}

export class DatabaseStorage implements IStorage {
  private shipmentCreatedListeners: Array<(shipment: Shipment) => void> = [];

  /** Listeners run after every successful shipment insert (Hub booking, pickup, partner pull). */
  onShipmentCreated(listener: (shipment: Shipment) => void): void {
    this.shipmentCreatedListeners.push(listener);
  }

  private emitShipmentCreated(shipment: Shipment): void {
    for (const listener of this.shipmentCreatedListeners) {
      try {
        listener(shipment);
      } catch (error) {
        console.error("[storage] shipment-created listener failed", error);
      }
    }
  }

  // User operations
  async getUserById(id: string): Promise<User | undefined> {
    await ensureUsersAuthColumns();
    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    await ensureUsersAuthColumns();
    const normalized = email.trim().toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
    return user;
  }

  async getUserByGoogleId(googleId: string): Promise<User | undefined> {
    await ensureUsersAuthColumns();
    const [user] = await db.select().from(users).where(eq(users.googleId, googleId)).limit(1);
    return user;
  }

  async createUser(user: UpsertUser): Promise<User> {
    await ensureUsersAuthColumns();
    const [created] = await db
      .insert(users)
      .values({
        ...user,
        email: user.email?.trim().toLowerCase(),
      })
      .returning();
    return created;
  }

  async updateUser(id: string, updates: Partial<UpsertUser>): Promise<User | undefined> {
    await ensureUsersAuthColumns();
    const [updated] = await db
      .update(users)
      .set({
        ...updates,
        ...(updates.email ? { email: updates.email.trim().toLowerCase() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    return updated;
  }

  // Office operations
  async getOfficeByUserId(userId: string): Promise<Office | undefined> {
    const [office] = await db.select().from(offices).where(eq(offices.userId, userId));
    if (office) return office;

    const [membership] = await db
      .select({ office: offices })
      .from(officeMembers)
      .innerJoin(offices, eq(officeMembers.officeId, offices.id))
      .where(
        and(
          eq(officeMembers.userId, userId),
          eq(officeMembers.status, "active"),
        ),
      )
      .limit(1);
    if (membership?.office) return membership.office;

    // Automatic reconciliation by user email:
    const user = await this.getUserById(userId);
    if (user?.email) {
      const normalizedEmail = user.email.toLowerCase().trim();

      // 1. If user is Super Admin, bind to the primary office or create default
      if (normalizedEmail === SUPER_ADMIN_EMAIL) {
        const [firstOffice] = await db.select().from(offices).limit(1);
        if (firstOffice) {
          await db.update(offices).set({ userId }).where(eq(offices.id, firstOffice.id));
          return { ...firstOffice, userId };
        } else {
          return this.createOffice({
            userId,
            name: "XGoo Courier",
            email: normalizedEmail,
            publicSlug: "xgoo-hq",
          });
        }
      }

      // 2. Check if an active office_members record exists for this email
      const [memberByEmail] = await db
        .select()
        .from(officeMembers)
        .where(eq(officeMembers.email, normalizedEmail))
        .limit(1);
      if (memberByEmail && memberByEmail.status === "active") {
        await db.update(officeMembers).set({ userId }).where(eq(officeMembers.id, memberByEmail.id));
        const [matchedOffice] = await db
          .select()
          .from(offices)
          .where(eq(offices.id, memberByEmail.officeId))
          .limit(1);
        if (matchedOffice) return matchedOffice;
      }
    }

    return undefined;
  }

  async createOffice(office: InsertOffice): Promise<Office> {
    if (!office.publicSlug) {
      office.publicSlug = await this.generateUniqueSlug(office.name || "office");
    }
    const [created] = await db.insert(offices).values(office).returning();
    await this.ensureDefaultBranchForOffice(created);
    return created;
  }

  async getOfficeMemberByUserId(userId: string): Promise<OfficeMember | undefined> {
    const [member] = await db
      .select()
      .from(officeMembers)
      .where(eq(officeMembers.userId, userId))
      .limit(1);
    if (member) return member;

    const user = await this.getUserById(userId);
    if (user?.email) {
      const normalizedEmail = user.email.toLowerCase().trim();
      const [memberByEmail] = await db
        .select()
        .from(officeMembers)
        .where(eq(officeMembers.email, normalizedEmail))
        .limit(1);
      if (memberByEmail) {
        await db.update(officeMembers).set({ userId }).where(eq(officeMembers.id, memberByEmail.id));
        return { ...memberByEmail, userId };
      }
    }

    return undefined;
  }

  async getOfficeMembersByOffice(officeId: string): Promise<OfficeMember[]> {
    return db
      .select()
      .from(officeMembers)
      .where(eq(officeMembers.officeId, officeId))
      .orderBy(asc(officeMembers.displayName), asc(officeMembers.email));
  }

  async upsertOfficeMember(member: InsertOfficeMember): Promise<OfficeMember> {
    const [saved] = await db
      .insert(officeMembers)
      .values(member)
      .onConflictDoUpdate({
        target: officeMembers.userId,
        set: {
          officeId: member.officeId,
          email: member.email,
          displayName: member.displayName,
          role: member.role,
          status: member.status,
          branchId: member.branchId,
          invitedByUserId: member.invitedByUserId,
          updatedAt: new Date(),
        },
      })
      .returning();
    return saved;
  }

  async updateOfficeMember(
    id: string,
    officeId: string,
    data: Partial<InsertOfficeMember>,
  ): Promise<OfficeMember | undefined> {
    const [updated] = await db
      .update(officeMembers)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(officeMembers.id, id), eq(officeMembers.officeId, officeId)))
      .returning();
    return updated;
  }

  async deleteOfficeMember(id: string, officeId: string): Promise<boolean> {
    const result = await db
      .delete(officeMembers)
      .where(and(eq(officeMembers.id, id), eq(officeMembers.officeId, officeId)));
    return (result.rowCount ?? 0) > 0;
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    let base = name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    if (!base) base = "office";
    let slug = base;
    let attempt = 0;
    while (true) {
      const existing = await this.getOfficeBySlug(slug);
      if (!existing) return slug;
      attempt++;
      slug = `${base}-${attempt}`;
    }
  }

  async getOffice(id: string): Promise<Office | undefined> {
    const [office] = await db.select().from(offices).where(eq(offices.id, id)).limit(1);
    return office;
  }

  async updateOffice(id: string, office: Partial<InsertOffice>): Promise<Office | undefined> {
    const [updated] = await db
      .update(offices)
      .set({ ...office, updatedAt: new Date() })
      .where(eq(offices.id, id))
      .returning();
    return updated;
  }

  // Customer operations
  async getCustomersByOffice(officeId: string, branchId?: string | null): Promise<Customer[]> {
    await ensureCustomerIntakeColumns();
    if (branchId === null) return [];
    if (!branchId) {
      return db.select().from(customers).where(eq(customers.officeId, officeId)).orderBy(desc(customers.createdAt));
    }
    const byBranch = await db
      .select()
      .from(customers)
      .where(and(eq(customers.officeId, officeId), eq(customers.branchId, branchId)))
      .orderBy(desc(customers.createdAt));
    await ensureHubBookingColumns();
    const linked = await db
      .selectDistinct({ customerId: shipments.customerId })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.branchId, branchId), isNotNull(shipments.customerId)));
    const linkedBookedBy = await db
      .selectDistinct({ customerId: shipments.bookedByCustomerId })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.branchId, branchId), isNotNull(shipments.bookedByCustomerId)));
    const linkedReceiver = await db
      .selectDistinct({ customerId: shipments.receiverCustomerId })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.branchId, branchId), isNotNull(shipments.receiverCustomerId)));
    const extraIds = Array.from(new Set([...linked, ...linkedBookedBy, ...linkedReceiver]
      .map((row) => row.customerId)))
      .filter((id): id is string => Boolean(id) && !byBranch.some((row) => row.id === id));
    if (extraIds.length === 0) return byBranch;
    const extra = await db
      .select()
      .from(customers)
      .where(and(eq(customers.officeId, officeId), inArray(customers.id, extraIds)));
    return [...byBranch, ...extra];
  }

  async upsertOfficeCustomer(
    officeId: string,
    branchId: string | null | undefined,
    data: {
      name: string;
      phone: string;
      email?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      pincode?: string | null;
      gstNumber?: string | null;
      customerType?: "walk_in" | "business";
    },
  ): Promise<Customer> {
    await ensureCustomerIntakeColumns();
    const digits = (value: string) => value.replace(/\D/g, "").slice(-10);
    const phone = digits(data.phone);
    const name = data.name.trim();
    const officeRows = await db.select().from(customers).where(eq(customers.officeId, officeId));
    const matches = officeRows.filter((row) => digits(row.phone) === phone);
    const existing = branchId
      ? matches.find((row) => row.branchId === branchId) || matches.find((row) => !row.branchId)
      : matches[0];
    const customerType = data.customerType === "business" ? "business" : "walk_in";
    const patch = {
      name,
      phone,
      email: data.email?.trim() || null,
      address: data.address?.trim() || null,
      city: data.city?.trim() || null,
      state: data.state?.trim() || null,
      pincode: data.pincode?.trim() || null,
      gstNumber: data.gstNumber?.trim() || null,
      ...(branchId ? { branchId } : {}),
    };
    if (existing) {
      const typePatch =
        customerType === "business" && existing.customerType !== "business"
          ? { customerType: "business" as const }
          : {};
      const updated = await this.updateCustomer(existing.id, { ...patch, ...typePatch });
      return updated ?? existing;
    }
    return this.createCustomer({
      officeId,
      customerType,
      paymentType: "prepaid",
      ...patch,
    });
  }

  async findOfficeCustomerByPhone(officeId: string, branchId: string | null | undefined, phone: string): Promise<Customer | undefined> {
    await ensureCustomerIntakeColumns();
    const digits = (value: string) => value.replace(/\D/g, "").slice(-10);
    const want = digits(phone);
    if (!want) return undefined;
    const rows = await db.select().from(customers).where(eq(customers.officeId, officeId));
    const matches = rows.filter((row) => digits(row.phone) === want);
    if (!branchId) return matches[0];
    return matches.find((row) => row.branchId === branchId) || matches.find((row) => !row.branchId) || matches[0];
  }

  async getCustomer(id: string): Promise<Customer | undefined> {
    const [customer] = await db.select().from(customers).where(eq(customers.id, id));
    return customer;
  }

  async createCustomer(customer: InsertCustomer): Promise<Customer> {
    await ensureCustomerIntakeColumns();
    const [created] = await db.insert(customers).values(customer).returning();
    return created;
  }

  async updateCustomer(id: string, customer: Partial<InsertCustomer>): Promise<Customer | undefined> {
    await ensureCustomerIntakeColumns();
    const [updated] = await db
      .update(customers)
      .set({ ...customer, updatedAt: new Date() })
      .where(eq(customers.id, id))
      .returning();
    return updated;
  }

  async deleteCustomer(id: string): Promise<boolean> {
    const result = await db.delete(customers).where(eq(customers.id, id));
    return true;
  }

  // Courier Partner operations
  async getPartnersByOffice(officeId: string): Promise<CourierPartner[]> {
    return db.select().from(courierPartners).where(eq(courierPartners.officeId, officeId)).orderBy(desc(courierPartners.createdAt));
  }

  async ensureHubBookingPartners(officeId: string): Promise<CourierPartner[]> {
    const existing = await this.getPartnersByOffice(officeId);
    const extra: CourierPartner[] = [];
    for (const def of HUB_BOOKING_COURIERS) {
      if (def.status !== "live") continue;
      const found = existing.find((partner) => matchHubBookingCourier(partner)?.key === def.key);
      if (found) continue;
      try {
        extra.push(
          await this.createPartner({
            officeId,
            name: def.name,
            code: def.codes[0],
            isActive: true,
            bookingMethod: def.bookingMethod,
            portalUrl: def.portalUrl,
          }),
        );
      } catch (error) {
        console.error(`[partners] failed to add ${def.name}:`, error);
      }
    }
    return extra.length > 0 ? [...existing, ...extra] : existing;
  }

  async getPartner(id: string): Promise<CourierPartner | undefined> {
    const [partner] = await db.select().from(courierPartners).where(eq(courierPartners.id, id));
    return partner;
  }

  async createPartner(partner: InsertCourierPartner): Promise<CourierPartner> {
    const [created] = await db.insert(courierPartners).values(partner).returning();
    return created;
  }

  async updatePartner(id: string, partner: Partial<InsertCourierPartner>): Promise<CourierPartner | undefined> {
    const [updated] = await db
      .update(courierPartners)
      .set({ ...partner, updatedAt: new Date() })
      .where(eq(courierPartners.id, id))
      .returning();
    return updated;
  }

  async deletePartner(id: string): Promise<boolean> {
    await db.delete(courierPartners).where(eq(courierPartners.id, id));
    return true;
  }

  // Tariff & pricing
  async getTariffVersionsByOffice(officeId: string): Promise<(TariffVersion & { partnerName?: string | null })[]> {
    const rows = await db
      .select({
        version: tariffVersions,
        partnerName: courierPartners.name,
      })
      .from(tariffVersions)
      .leftJoin(courierPartners, eq(tariffVersions.courierPartnerId, courierPartners.id))
      .where(eq(tariffVersions.officeId, officeId))
      .orderBy(desc(tariffVersions.createdAt));
    return rows.map((r) => ({ ...r.version, partnerName: r.partnerName }));
  }

  async getTariffVersion(id: string): Promise<TariffVersion | undefined> {
    const [row] = await db.select().from(tariffVersions).where(eq(tariffVersions.id, id));
    return row;
  }

  async createTariffVersion(version: InsertTariffVersion): Promise<TariffVersion> {
    const [created] = await db.insert(tariffVersions).values(version).returning();
    return created;
  }

  async updateTariffVersion(id: string, data: Partial<InsertTariffVersion>): Promise<TariffVersion | undefined> {
    const [updated] = await db
      .update(tariffVersions)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(tariffVersions.id, id))
      .returning();
    return updated;
  }

  async deleteTariffVersion(id: string): Promise<boolean> {
    await db.delete(tariffVersions).where(eq(tariffVersions.id, id));
    return true;
  }

  async activateTariffVersion(id: string, officeId: string): Promise<TariffVersion | undefined> {
    const version = await this.getTariffVersion(id);
    if (!version || version.officeId !== officeId) return undefined;

    const now = new Date();
    await db
      .update(tariffVersions)
      .set({ status: "expired", updatedAt: now })
      .where(
        and(
          eq(tariffVersions.officeId, officeId),
          eq(tariffVersions.status, "active"),
          ne(tariffVersions.id, id),
        ),
      );

    const [activated] = await db
      .update(tariffVersions)
      .set({ status: "active", validFrom: version.validFrom || now, updatedAt: now })
      .where(eq(tariffVersions.id, id))
      .returning();
    return activated;
  }

  async insertTariffRateRows(rows: InsertTariffRateRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const batchSize = 500;
    for (let i = 0; i < rows.length; i += batchSize) {
      await db.insert(tariffRateRows).values(rows.slice(i, i + batchSize));
    }
    return rows.length;
  }

  async getActiveTariffRows(officeId: string, courierPartnerId: string): Promise<TariffRateRow[]> {
    const activeVersions = await db
      .select({ id: tariffVersions.id })
      .from(tariffVersions)
      .where(
        and(
          eq(tariffVersions.officeId, officeId),
          eq(tariffVersions.status, "active"),
          or(
            eq(tariffVersions.courierPartnerId, courierPartnerId),
            sql`${tariffVersions.courierPartnerId} IS NULL`,
          ),
        ),
      );

    if (activeVersions.length === 0) return [];

    const versionIds = activeVersions.map((v) => v.id);
    return db
      .select()
      .from(tariffRateRows)
      .where(
        and(
          eq(tariffRateRows.officeId, officeId),
          eq(tariffRateRows.courierPartnerId, courierPartnerId),
          inArray(tariffRateRows.tariffVersionId, versionIds),
        ),
      );
  }

  async getTariffRateRowsByVersion(tariffVersionId: string): Promise<TariffRateRow[]> {
    return db
      .select()
      .from(tariffRateRows)
      .where(eq(tariffRateRows.tariffVersionId, tariffVersionId))
      .orderBy(asc(tariffRateRows.weightMin));
  }

  async getConsolidatedRateCard(officeId: string) {
    const versions = await this.getTariffVersionsByOffice(officeId);
    const selected = versions.filter((version) => version.status === "active" || version.status === "draft");
    const rowSets = await Promise.all(selected.map((version) => this.getTariffRateRowsEnriched(version.id)));
    return {
      versions: selected,
      rows: rowSets.flat().filter((row) => row.isActive !== false),
    };
  }

  async getTariffRateRowsEnriched(tariffVersionId: string) {
    const rows = await db
      .select({
        row: tariffRateRows,
        partnerName: courierPartners.name,
        partnerCode: courierPartners.code,
      })
      .from(tariffRateRows)
      .innerJoin(courierPartners, eq(tariffRateRows.courierPartnerId, courierPartners.id))
      .where(eq(tariffRateRows.tariffVersionId, tariffVersionId))
      .orderBy(asc(tariffRateRows.weightMin));
    return rows.map((r) => ({
      ...r.row,
      partnerName: r.partnerName,
      partnerCode: r.partnerCode,
    }));
  }

  async getTariffRateRow(id: string): Promise<TariffRateRow | undefined> {
    const [row] = await db.select().from(tariffRateRows).where(eq(tariffRateRows.id, id));
    return row;
  }

  async updateTariffRateRow(id: string, data: Partial<InsertTariffRateRow>): Promise<TariffRateRow | undefined> {
    const [updated] = await db
      .update(tariffRateRows)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(tariffRateRows.id, id))
      .returning();
    return updated;
  }

  async deleteTariffRateRows(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    await db.delete(tariffRateRows).where(inArray(tariffRateRows.id, ids));
    return ids.length;
  }

  async bulkSaveTariffRows(
    versionId: string,
    officeId: string,
    rows: Array<Partial<InsertTariffRateRow> & { id?: string }>,
    userId?: string,
  ): Promise<{ created: number; updated: number }> {
    let created = 0;
    let updated = 0;
    for (const row of rows) {
      const { id, ...data } = row;
      if (id && !id.startsWith("new-")) {
        await this.updateTariffRateRow(id, { ...data, updatedBy: userId || null });
        updated++;
      } else {
        await db.insert(tariffRateRows).values({
          tariffVersionId: versionId,
          officeId,
          courierPartnerId: data.courierPartnerId!,
          serviceType: data.serviceType || "surface",
          shipmentType: data.shipmentType || "domestic",
          originCountry: data.originCountry || "IN",
          destinationCountry: data.destinationCountry || null,
          originPincode: data.originPincode || null,
          destinationPincode: data.destinationPincode || null,
          originZone: data.originZone || null,
          destinationZone: data.destinationZone || null,
          weightMin: data.weightMin || "0",
          weightMax: data.weightMax || "999",
          tariffAmount: data.tariffAmount || "0",
          fixedMargin: data.fixedMargin || "0",
          percentageMargin: data.percentageMargin || "0",
          affiliateMargin: data.affiliateMargin || "0",
          offerDiscount: data.offerDiscount || "0",
          fuelCharge: data.fuelCharge || "0",
          handlingCharge: data.handlingCharge || "0",
          insuranceCharge: data.insuranceCharge || "0",
          remoteAreaCharge: data.remoteAreaCharge || "0",
          gst: data.gst || "0",
          customerPrice: data.customerPrice || "0",
          transitDays: data.transitDays ?? null,
          isActive: data.isActive !== false,
          notes: data.notes || null,
          customFields: data.customFields || {},
          updatedBy: userId || null,
        });
        created++;
      }
    }
    const count = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(tariffRateRows)
      .where(eq(tariffRateRows.tariffVersionId, versionId));
    await this.updateTariffVersion(versionId, { rowCount: count[0]?.c ?? 0 });
    return { created, updated };
  }

  async compareTariffVersions(versionAId: string, versionBId: string) {
    const [rowsA, rowsB] = await Promise.all([
      this.getTariffRateRowsByVersion(versionAId),
      this.getTariffRateRowsByVersion(versionBId),
    ]);
    const mapA = new Map(rowsA.map((r) => [
      `${r.courierPartnerId}|${r.serviceType}|${r.weightMin}|${r.weightMax}|${r.originPincode}|${r.destinationPincode}`,
      parseFloat(r.customerPrice || r.tariffAmount || "0"),
    ]));
    const mapB = new Map(rowsB.map((r) => [
      `${r.courierPartnerId}|${r.serviceType}|${r.weightMin}|${r.weightMax}|${r.originPincode}|${r.destinationPincode}`,
      { price: parseFloat(r.customerPrice || r.tariffAmount || "0"), row: r },
    ]));
    const keys = Array.from(new Set([...Array.from(mapA.keys()), ...Array.from(mapB.keys())]));
    const result: Array<{ weight: string; oldPrice: number; newPrice: number; diff: number; pctDiff: number }> = [];
    for (const key of keys) {
      const oldPrice = mapA.get(key) ?? 0;
      const bEntry = mapB.get(key);
      const newPrice = bEntry?.price ?? 0;
      const weight = bEntry?.row ? `${bEntry.row.weightMin}–${bEntry.row.weightMax}` : key.split("|")[2] + "–" + key.split("|")[3];
      const diff = newPrice - oldPrice;
      const pctDiff = oldPrice > 0 ? Math.round((diff / oldPrice) * 10000) / 100 : newPrice > 0 ? 100 : 0;
      result.push({ weight, oldPrice, newPrice, diff, pctDiff });
    }
    return result.sort((a, b) => a.weight.localeCompare(b.weight));
  }

  async archiveTariffVersion(id: string, officeId: string): Promise<TariffVersion | undefined> {
    const version = await this.getTariffVersion(id);
    if (!version || version.officeId !== officeId) return undefined;
    const [archived] = await db
      .update(tariffVersions)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(tariffVersions.id, id))
      .returning();
    return archived;
  }

  async quotePrice(officeId: string, input: PricingQuoteInput): Promise<PricingQuoteResult | null> {
    const partner = await this.getPartner(input.courierPartnerId);
    if (!partner || partner.officeId !== officeId || !partner.isActive) return null;
    const liveQuote = await tryDelhiveryLiveQuote(partner, input);
    if (liveQuote) return liveQuote;
    const rows = await this.getActiveTariffRows(officeId, input.courierPartnerId);
    return buildQuote(partner, rows, input);
  }

  async quoteAllPartners(
    officeId: string,
    input: Omit<PricingQuoteInput, "courierPartnerId">,
  ): Promise<Array<PricingQuoteResult & { partnerName: string; partnerCode: string }>> {
    const partners = (await this.getPartnersByOffice(officeId)).filter((p) => p.isActive);
    const results: Array<PricingQuoteResult & { partnerName: string; partnerCode: string }> = [];

    for (const partner of partners) {
      const fullInput: PricingQuoteInput = { ...input, courierPartnerId: partner.id };
      const liveQuote = await tryDelhiveryLiveQuote(partner, fullInput);
      const quote =
        liveQuote ||
        buildQuote(partner, await this.getActiveTariffRows(officeId, partner.id), fullInput);
      results.push({
        ...quote,
        partnerName: partner.name,
        partnerCode: partner.code,
      });
    }

    return results.sort((a, b) => a.sellPrice - b.sellPrice);
  }

  // Shipment operations
  async getShipmentsByOffice(officeId: string, branchId?: string | null): Promise<ShipmentWithRelations[]> {
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    if (branchId === null) return [];
    const results = await db
      .select()
      .from(shipments)
      .leftJoin(customers, eq(shipments.customerId, customers.id))
      .leftJoin(courierPartners, eq(shipments.courierPartnerId, courierPartners.id))
      .where(officeAndStore(shipments.officeId, officeId, shipments.branchId, branchId))
      .orderBy(desc(shipments.bookedAt));

    const partyMap = await this.loadPartyCustomers(
      results.map((row) => row.shipments.bookedByCustomerId),
      results.map((row) => row.shipments.receiverCustomerId),
    );
    return results.map((row) => this.mapShipmentWithParties(row, partyMap));
  }

  async searchShipments(officeId: string, query: string, branchId?: string | null): Promise<ShipmentWithRelations[]> {
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    const pattern = likeContainsPattern(query);
    if (!pattern || branchId === null) return [];
    const results = await db
      .select()
      .from(shipments)
      .leftJoin(customers, eq(shipments.customerId, customers.id))
      .leftJoin(courierPartners, eq(shipments.courierPartnerId, courierPartners.id))
      .where(
        and(
          officeAndStore(shipments.officeId, officeId, shipments.branchId, branchId),
          or(
            ilike(shipments.bookingNumber, pattern),
            ilike(shipments.awbNumber, pattern),
            ilike(shipments.externalAwb, pattern),
            ilike(shipments.xgooOrderId, pattern),
          ),
        ),
      )
      .orderBy(desc(shipments.bookedAt))
      .limit(8);

    const partyMap = await this.loadPartyCustomers(
      results.map((row) => row.shipments.bookedByCustomerId),
      results.map((row) => row.shipments.receiverCustomerId),
    );
    return results.map((row) => this.mapShipmentWithParties(row, partyMap));
  }

  async searchBookingRequests(officeId: string, query: string, branchId?: string | null): Promise<BookingRequest[]> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    const pattern = likeContainsPattern(query);
    if (!pattern || branchId === null) return [];
    return db
      .select()
      .from(bookingRequests)
      .where(
        and(
          officeAndStore(bookingRequests.officeId, officeId, bookingRequests.branchId, branchId),
          or(
            ilike(bookingRequests.requestNumber, pattern),
            ilike(bookingRequests.xgooOrderId, pattern),
          ),
        ),
      )
      .orderBy(desc(bookingRequests.createdAt))
      .limit(8);
  }

  async getShipment(id: string): Promise<ShipmentWithRelations | undefined> {
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    const results = await db
      .select()
      .from(shipments)
      .leftJoin(customers, eq(shipments.customerId, customers.id))
      .leftJoin(courierPartners, eq(shipments.courierPartnerId, courierPartners.id))
      .where(eq(shipments.id, id));

    if (results.length === 0) return undefined;

    const row = results[0];
    const partyMap = await this.loadPartyCustomers(
      [row.shipments.bookedByCustomerId],
      [row.shipments.receiverCustomerId],
    );
    return this.mapShipmentWithParties(row, partyMap);
  }

  private mapShipmentWithParties(
    row: {
      shipments: Shipment;
      customers: Customer | null;
      courier_partners: CourierPartner | null;
    },
    partyMap: Map<string, Customer>,
  ): ShipmentWithRelations {
    return {
      ...row.shipments,
      customer: row.customers,
      bookedByCustomer: row.shipments.bookedByCustomerId
        ? partyMap.get(row.shipments.bookedByCustomerId) ?? null
        : null,
      receiverCustomer: row.shipments.receiverCustomerId
        ? partyMap.get(row.shipments.receiverCustomerId) ?? null
        : null,
      courierPartner: row.courier_partners,
    };
  }

  /** Batch-load shipper + consignee customer rows. */
  private async loadPartyCustomers(
    shipperIds: Array<string | null | undefined>,
    consigneeIds: Array<string | null | undefined>,
  ): Promise<Map<string, Customer>> {
    const unique = Array.from(
      new Set(
        [...shipperIds, ...consigneeIds].filter((id): id is string => Boolean(id)),
      ),
    );
    const map = new Map<string, Customer>();
    if (unique.length === 0) return map;
    const rows = await db.select().from(customers).where(inArray(customers.id, unique));
    for (const row of rows) map.set(row.id, row);
    return map;
  }

  async setShipmentBookedByCustomer(id: string, customerId: string | null): Promise<Shipment | undefined> {
    await ensureHubBookingColumns();
    const [updated] = await db
      .update(shipments)
      .set({ bookedByCustomerId: customerId, updatedAt: new Date() })
      .where(eq(shipments.id, id))
      .returning();
    return updated;
  }

  async setShipmentReceiverCustomer(id: string, customerId: string | null): Promise<Shipment | undefined> {
    await ensureHubBookingColumns();
    const [updated] = await db
      .update(shipments)
      .set({ receiverCustomerId: customerId, updatedAt: new Date() })
      .where(eq(shipments.id, id))
      .returning();
    return updated;
  }

  async linkShipmentPartyCustomers(
    shipmentId: string,
    officeId: string,
    branchId: string | null | undefined,
    parties: {
      shipper?: {
        name: string;
        phone: string;
        email?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        pincode?: string | null;
        gstNumber?: string | null;
        customerType?: "walk_in" | "business";
      } | null;
      consignee?: {
        name: string;
        phone: string;
        email?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        pincode?: string | null;
        gstNumber?: string | null;
        customerType?: "walk_in" | "business";
      } | null;
    },
  ): Promise<ShipmentWithRelations | undefined> {
    await ensureHubBookingColumns();
    const patch: Partial<InsertShipment> = { updatedAt: new Date() };
    if (parties.shipper?.name?.trim() && parties.shipper.phone) {
      const shipper = await this.upsertOfficeCustomer(officeId, branchId, parties.shipper);
      patch.bookedByCustomerId = shipper.id;
      patch.customerId = shipper.id;
    }
    if (parties.consignee?.name?.trim() && parties.consignee.phone) {
      const consignee = await this.upsertOfficeCustomer(officeId, branchId, parties.consignee);
      patch.receiverCustomerId = consignee.id;
    }
    if (Object.keys(patch).length > 1) {
      await db.update(shipments).set(patch).where(eq(shipments.id, shipmentId));
    }
    return this.getShipment(shipmentId);
  }

  async getBookedByCustomerShipmentCounts(officeId: string, branchId?: string | null): Promise<Record<string, number>> {
    await ensureHubBookingColumns();
    if (branchId === null) return {};
    const scope = officeAndStore(shipments.officeId, officeId, shipments.branchId, branchId);
    const [shipperRows, consigneeRows] = await Promise.all([
      db
        .select({ customerId: shipments.bookedByCustomerId, total: count() })
        .from(shipments)
        .where(and(scope, isNotNull(shipments.bookedByCustomerId)))
        .groupBy(shipments.bookedByCustomerId),
      db
        .select({ customerId: shipments.receiverCustomerId, total: count() })
        .from(shipments)
        .where(and(scope, isNotNull(shipments.receiverCustomerId)))
        .groupBy(shipments.receiverCustomerId),
    ]);
    const out: Record<string, number> = {};
    for (const row of [...shipperRows, ...consigneeRows]) {
      if (!row.customerId) continue;
      out[row.customerId] = (out[row.customerId] || 0) + (Number(row.total) || 0);
    }
    return out;
  }

  async allocateBookingNumber(input: {
    channel?: string | null;
    shipmentType?: string | null;
    partnerCode?: string | null;
    partnerName?: string | null;
  }): Promise<string> {
    await ensureBookingNumberSequenceTable();
    const prefix = xgooBookingNumberPrefix(input);
    const bumped = await db.execute(sql`
      INSERT INTO booking_number_sequences (prefix, next_seq)
      VALUES (${prefix}, 1)
      ON CONFLICT (prefix) DO UPDATE
      SET next_seq = booking_number_sequences.next_seq + 1,
          updated_at = now()
      RETURNING next_seq
    `);
    let seq = returningSeq(bumped);
    if (seq <= 1) {
      const [existing] = await db
        .select({ bookingNumber: shipments.bookingNumber })
        .from(shipments)
        .where(like(shipments.bookingNumber, `${prefix}%`))
        .orderBy(desc(shipments.bookingNumber))
        .limit(1);
      const highest = bookingNumberSequence(existing?.bookingNumber, prefix);
      if (highest >= seq) {
        seq = highest + 1;
        await db.execute(sql`
          UPDATE booking_number_sequences
          SET next_seq = ${seq}, updated_at = now()
          WHERE prefix = ${prefix} AND next_seq < ${seq}
        `);
      }
    }
    if (seq < 1) seq = 1;
    return formatXgooBookingNumber(prefix, seq);
  }

  async createShipment(
    shipment: InsertShipment,
    preferredBookingNumber?: string | null,
    channel?: string | null,
  ): Promise<Shipment> {
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    const partner = shipment.courierPartnerId
      ? await this.getPartner(shipment.courierPartnerId)
      : undefined;
    const allocate = () =>
      this.allocateBookingNumber({
        channel: parseBookingChannel(channel) || "SR",
        shipmentType: shipment.shipmentType,
        partnerCode: partner?.code,
        partnerName: partner?.name,
      });
    let bookingNumber = (preferredBookingNumber || "").trim().toUpperCase();
    if (!isXgooBookingNumber(bookingNumber)) {
      bookingNumber = await allocate();
    } else {
      const [existing] = await db
        .select({ id: shipments.id })
        .from(shipments)
        .where(eq(shipments.bookingNumber, bookingNumber))
        .limit(1);
      if (existing) bookingNumber = await allocate();
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const [created] = await db
          .insert(shipments)
          .values({ ...shipment, bookingNumber })
          .returning();
        this.emitShipmentCreated(created);
        return created;
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code !== "23505" || attempt === 5) throw error;
        bookingNumber = await allocate();
      }
    }
    throw new Error("Could not allocate a unique booking ID");
  }

  async updateShipmentStatus(id: string, status: string): Promise<Shipment | undefined> {
    const updates: Partial<Shipment> = {
      status,
      updatedAt: new Date(),
    };

    if (status === "picked_up") {
      updates.pickedUpAt = new Date();
    } else if (status === "delivered") {
      updates.deliveredAt = new Date();
    }

    const [updated] = await db
      .update(shipments)
      .set(updates)
      .where(eq(shipments.id, id))
      .returning();
    return updated;
  }

  async updateShipmentPartnerSync(
    id: string,
    data: {
      partnerSyncStatus?: string;
      externalAwb?: string | null;
      awbNumber?: string | null;
      partnerSyncError?: string | null;
      partnerSyncedAt?: Date | null;
    },
  ): Promise<Shipment | undefined> {
    const updates: Partial<Shipment> = {
      updatedAt: new Date(),
    };

    if (data.partnerSyncStatus !== undefined) {
      updates.partnerSyncStatus = data.partnerSyncStatus;
    }
    if (data.externalAwb !== undefined) {
      updates.externalAwb = data.externalAwb;
    }
    if (data.awbNumber !== undefined) {
      updates.awbNumber = data.awbNumber;
    }
    if (data.partnerSyncError !== undefined) {
      updates.partnerSyncError = data.partnerSyncError;
    }
    if (data.partnerSyncedAt !== undefined) {
      updates.partnerSyncedAt = data.partnerSyncedAt;
    }

    const [updated] = await db
      .update(shipments)
      .set(updates)
      .where(eq(shipments.id, id))
      .returning();
    return updated;
  }

  async updateShipmentImport(id: string, data: Partial<InsertShipment>): Promise<Shipment | undefined> {
    await ensureHubBookingColumns();
    const [updated] = await db
      .update(shipments)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(shipments.id, id))
      .returning();
    return updated;
  }

  async getLatestBookingJob(shipmentId: string): Promise<BookingJob | undefined> {
    const [job] = await db
      .select()
      .from(bookingJobs)
      .where(eq(bookingJobs.shipmentId, shipmentId))
      .orderBy(desc(bookingJobs.createdAt))
      .limit(1);
    return job;
  }

  async createBookingJob(job: InsertBookingJob): Promise<BookingJob> {
    const [created] = await db.insert(bookingJobs).values(job).returning();
    return created;
  }

  async updateBookingJob(id: string, data: Partial<BookingJob>): Promise<BookingJob | undefined> {
    const [updated] = await db
      .update(bookingJobs)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(bookingJobs.id, id))
      .returning();
    return updated;
  }

  async addBookingEvent(event: InsertBookingEvent): Promise<BookingEvent> {
    const [created] = await db.insert(bookingEvents).values(event).returning();
    return created;
  }

  async getBookingEvents(jobId: string): Promise<BookingEvent[]> {
    return db
      .select()
      .from(bookingEvents)
      .where(eq(bookingEvents.jobId, jobId))
      .orderBy(asc(bookingEvents.createdAt));
  }

  // Payment operations
  async createPayment(payment: InsertPayment): Promise<Payment> {
    const [created] = await db.insert(payments).values(payment).returning();
    return created;
  }

  async getPaymentByShipment(shipmentId: string): Promise<Payment | undefined> {
    const [payment] = await db.select().from(payments).where(eq(payments.shipmentId, shipmentId));
    return payment;
  }

  async getPaymentByQuotation(quotationId: string): Promise<Payment | undefined> {
    const [payment] = await db.select().from(payments).where(eq(payments.quotationId, quotationId));
    return payment;
  }

  async getLatestQuotationForBooking(bookingRequestId: string): Promise<Quotation | undefined> {
    const [quotation] = await db
      .select()
      .from(quotations)
      .where(eq(quotations.bookingRequestId, bookingRequestId))
      .orderBy(desc(quotations.createdAt))
      .limit(1);
    return quotation;
  }

  // Invoice operations
  async createInvoice(invoice: InsertInvoice): Promise<Invoice> {
    await ensureInvoiceColumns();
    const [created] = await db.insert(invoices).values(invoice).returning();
    return created;
  }

  async getInvoiceByShipment(shipmentId: string): Promise<Invoice | undefined> {
    await ensureInvoiceColumns();
    const [invoice] = await db.select().from(invoices).where(eq(invoices.shipmentId, shipmentId));
    return invoice;
  }

  // Quotation operations
  async getQuotationsByOffice(officeId: string): Promise<Quotation[]> {
    return db.select().from(quotations).where(eq(quotations.officeId, officeId)).orderBy(desc(quotations.createdAt));
  }

  async getQuotation(id: string): Promise<Quotation | undefined> {
    const [quotation] = await db.select().from(quotations).where(eq(quotations.id, id));
    return quotation;
  }

  async createQuotation(quotation: InsertQuotation): Promise<Quotation> {
    const quotationNumber = `QT${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 4).toUpperCase()}`;
    const [created] = await db
      .insert(quotations)
      .values({ ...quotation, quotationNumber })
      .returning();
    return created;
  }

  async updateQuotation(id: string, quotation: Partial<InsertQuotation>): Promise<Quotation | undefined> {
    const [updated] = await db
      .update(quotations)
      .set({ ...quotation, updatedAt: new Date() })
      .where(eq(quotations.id, id))
      .returning();
    return updated;
  }

  async deleteQuotation(id: string): Promise<boolean> {
    await db.delete(quotations).where(eq(quotations.id, id));
    return true;
  }

  // Booking Request operations
  async getBookingRequestsByOffice(
    officeId: string,
    branchId?: string | null,
  ): Promise<BookingRequest[]> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    if (branchId === null) return [];
    return db
      .select()
      .from(bookingRequests)
      .where(officeAndStore(bookingRequests.officeId, officeId, bookingRequests.branchId, branchId))
      .orderBy(desc(bookingRequests.createdAt));
  }

  async getBookingRequest(id: string): Promise<BookingRequest | undefined> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    await ensureReferralSchema();
    const [request] = await db.select().from(bookingRequests).where(eq(bookingRequests.id, id));
    return request;
  }

  async createBookingRequest(request: InsertBookingRequest): Promise<BookingRequest> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    await ensureReferralSchema();
    const requestNumber = `BR${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 4).toUpperCase()}`;
    const [created] = await db
      .insert(bookingRequests)
      .values({ ...request, requestNumber })
      .returning();
    return created;
  }

  async updateBookingRequestStatus(id: string, status: string, convertedShipmentId?: string): Promise<BookingRequest | undefined> {
    const updates: any = {
      status,
      reviewedAt: new Date(),
    };
    if (convertedShipmentId) {
      updates.convertedShipmentId = convertedShipmentId;
    }
    const [updated] = await db
      .update(bookingRequests)
      .set(updates)
      .where(eq(bookingRequests.id, id))
      .returning();
    return updated;
  }

  async deleteBookingRequests(officeId: string, ids: string[]): Promise<number> {
    const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) return 0;

    const owned = await db
      .select({ id: bookingRequests.id })
      .from(bookingRequests)
      .where(and(eq(bookingRequests.officeId, officeId), inArray(bookingRequests.id, uniqueIds)));
    const ownedIds = owned.map((row) => row.id);
    if (ownedIds.length === 0) return 0;

    // Clear optional FKs that are not ON DELETE CASCADE before removing requests.
    await db
      .update(quotations)
      .set({ bookingRequestId: null, updatedAt: new Date() })
      .where(inArray(quotations.bookingRequestId, ownedIds));

    const idList = sql.join(
      ownedIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const cleanupStatements = [
      sql`UPDATE business_daily_jobs SET booking_request_id = NULL WHERE booking_request_id IN (${idList})`,
      sql`UPDATE business_orders SET booking_request_id = NULL WHERE booking_request_id IN (${idList})`,
      sql`DELETE FROM referral_commissions WHERE booking_request_id IN (${idList})`,
    ];
    for (const statement of cleanupStatements) {
      try {
        await db.execute(statement);
      } catch (error) {
        // Optional satellite tables may be missing in older schemas.
        console.warn("Booking request delete dependency cleanup:", error);
      }
    }

    const deleted = await db
      .delete(bookingRequests)
      .where(and(eq(bookingRequests.officeId, officeId), inArray(bookingRequests.id, ownedIds)))
      .returning({ id: bookingRequests.id });
    return deleted.length;
  }

  async getShipmentForBookingRequest(request: BookingRequest): Promise<Shipment | undefined> {
    if (request.convertedShipmentId) {
      return this.getShipment(request.convertedShipmentId);
    }

    if (!request.senderPhone || !request.receiverPhone || !request.createdAt) {
      return undefined;
    }

    const [matched] = await db
      .select()
      .from(shipments)
      .where(
        and(
          eq(shipments.officeId, request.officeId),
          eq(shipments.senderPhone, request.senderPhone),
          eq(shipments.receiverPhone, request.receiverPhone),
          gte(shipments.bookedAt, request.createdAt),
        ),
      )
      .orderBy(desc(shipments.bookedAt))
      .limit(1);

    if (matched) {
      await this.updateBookingRequestStatus(request.id, "converted", matched.id);
      return matched;
    }

    return undefined;
  }

  async getBookingRequestByShipmentId(
    shipmentId: string,
  ): Promise<BookingRequest | undefined> {
    await ensureBookingPackageColumns();
    const [request] = await db
      .select()
      .from(bookingRequests)
      .where(eq(bookingRequests.convertedShipmentId, shipmentId))
      .limit(1);
    return request;
  }

  // Customer User operations
  async getCustomerUserByPhone(officeId: string, phone: string, accountType?: string): Promise<CustomerUser | undefined> {
    await ensureCustomerUserSchema();
    const digits = phone.replace(/\D/g, "");
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
    const [user] = await db.select().from(customerUsers).where(
      and(
        eq(customerUsers.officeId, officeId),
        or(
          eq(customerUsers.phone, phone),
          eq(customerUsers.phone, last10),
          eq(customerUsers.phone, digits),
        ),
        accountType ? eq(customerUsers.accountType, accountType) : undefined,
      )
    );
    return user;
  }

  async getCustomerUserByEmail(officeId: string, email: string, accountType?: string): Promise<CustomerUser | undefined> {
    await ensureCustomerUserSchema();
    const [user] = await db.select().from(customerUsers).where(
      and(
        eq(customerUsers.officeId, officeId),
        eq(customerUsers.email, email),
        accountType ? eq(customerUsers.accountType, accountType) : undefined,
      )
    );
    return user;
  }

  async getCustomerUserByGoogleId(officeId: string, googleId: string, accountType?: string): Promise<CustomerUser | undefined> {
    await ensureCustomerUserSchema();
    const [user] = await db.select().from(customerUsers).where(
      and(
        eq(customerUsers.officeId, officeId),
        eq(customerUsers.googleId, googleId),
        accountType ? eq(customerUsers.accountType, accountType) : undefined,
      )
    );
    return user;
  }

  async getCustomerUser(id: string): Promise<CustomerUser | undefined> {
    await ensureCustomerUserSchema();
    const [user] = await db.select().from(customerUsers).where(eq(customerUsers.id, id));
    return user;
  }

  async createCustomerUser(user: InsertCustomerUser): Promise<CustomerUser> {
    await ensureCustomerUserSchema();
    const [created] = await db.insert(customerUsers).values(user).returning();
    return created;
  }

  async updateCustomerUser(id: string, data: Partial<InsertCustomerUser>): Promise<CustomerUser | undefined> {
    await ensureCustomerUserSchema();
    const [updated] = await db
      .update(customerUsers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(customerUsers.id, id))
      .returning();
    return updated;
  }

  // Customer Session operations
  async createCustomerSession(session: InsertCustomerSession): Promise<CustomerSession> {
    const [created] = await db.insert(customerSessions).values(session).returning();
    return created;
  }

  async getCustomerSessionByToken(token: string): Promise<CustomerSession | undefined> {
    const [session] = await db.select().from(customerSessions).where(
      and(eq(customerSessions.token, token), gte(customerSessions.expiresAt, new Date()))
    );
    return session;
  }

  async deleteCustomerSession(token: string): Promise<boolean> {
    await db.delete(customerSessions).where(eq(customerSessions.token, token));
    return true;
  }

  async deleteExpiredSessions(): Promise<void> {
    await db.delete(customerSessions).where(lte(customerSessions.expiresAt, new Date()));
  }

  async upsertCustomerPushToken(
    customerUserId: string,
    token: string,
    platform: string,
  ): Promise<CustomerPushToken> {
    const [saved] = await db
      .insert(customerPushTokens)
      .values({ customerUserId, token, platform })
      .onConflictDoUpdate({
        target: customerPushTokens.token,
        set: { customerUserId, platform, updatedAt: new Date() },
      })
      .returning();
    return saved;
  }

  async getCustomerPushTokens(customerUserId: string): Promise<CustomerPushToken[]> {
    return db
      .select()
      .from(customerPushTokens)
      .where(eq(customerPushTokens.customerUserId, customerUserId));
  }

  async createCustomerNotification(
    notification: InsertCustomerNotification,
  ): Promise<CustomerNotification> {
    const [created] = await db
      .insert(customerNotifications)
      .values(notification)
      .returning();
    return created;
  }

  async getCustomerNotifications(
    customerUserId: string,
  ): Promise<CustomerNotification[]> {
    return db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.customerUserId, customerUserId))
      .orderBy(desc(customerNotifications.createdAt));
  }

  async markCustomerNotificationsRead(
    customerUserId: string,
    id?: string,
  ): Promise<void> {
    await db
      .update(customerNotifications)
      .set({ readAt: new Date() })
      .where(
        id
          ? and(
              eq(customerNotifications.customerUserId, customerUserId),
              eq(customerNotifications.id, id),
            )
          : eq(customerNotifications.customerUserId, customerUserId),
      );
  }

  // Customer booking requests
  async getBookingRequestsByCustomerUser(
    customerUserId: string,
    opts?: { officeId?: string; phone?: string | null },
  ): Promise<BookingRequest[]> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    const digits = (opts?.phone || "").replace(/\D/g, "");
    const phone = digits.length >= 10 ? digits.slice(-10) : digits;
    const officeId = opts?.officeId;

    if (officeId && phone.length >= 10) {
      const phoneMatch = sql`RIGHT(REGEXP_REPLACE(COALESCE(${bookingRequests.senderPhone}, ''), '[^0-9]', '', 'g'), 10) = ${phone}`;
      await db
        .update(bookingRequests)
        .set({ customerUserId })
        .where(
          and(
            eq(bookingRequests.officeId, officeId),
            or(isNull(bookingRequests.customerUserId), eq(bookingRequests.customerUserId, customerUserId)),
            phoneMatch,
          ),
        );
      return db
        .select()
        .from(bookingRequests)
        .where(
          or(
            eq(bookingRequests.customerUserId, customerUserId),
            and(
              eq(bookingRequests.officeId, officeId),
              phoneMatch,
              or(isNull(bookingRequests.customerUserId), eq(bookingRequests.customerUserId, customerUserId)),
            ),
          ),
        )
        .orderBy(desc(bookingRequests.createdAt));
    }

    return db.select().from(bookingRequests)
      .where(eq(bookingRequests.customerUserId, customerUserId))
      .orderBy(desc(bookingRequests.createdAt));
  }

  async getCustomerAddresses(customerUserId: string): Promise<CustomerAddress[]> {
    return db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.customerUserId, customerUserId))
      .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.createdAt));
  }

  async createCustomerAddress(address: InsertCustomerAddress): Promise<CustomerAddress> {
    if (address.isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(
          and(
            eq(customerAddresses.customerUserId, address.customerUserId),
            eq(customerAddresses.addressType, address.addressType || "sender")
          )
        );
    }
    const [created] = await db.insert(customerAddresses).values(address).returning();
    return created;
  }

  async updateCustomerAddress(
    id: string,
    customerUserId: string,
    data: Partial<InsertCustomerAddress>
  ): Promise<CustomerAddress | undefined> {
    if (data.isDefault) {
      const [existing] = await db.select().from(customerAddresses).where(eq(customerAddresses.id, id));
      if (existing) {
        await db
          .update(customerAddresses)
          .set({ isDefault: false })
          .where(
            and(
              eq(customerAddresses.customerUserId, customerUserId),
              eq(customerAddresses.addressType, existing.addressType)
            )
          );
      }
    }
    const [updated] = await db
      .update(customerAddresses)
      .set(data)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.customerUserId, customerUserId)))
      .returning();
    return updated;
  }

  async deleteCustomerAddress(id: string, customerUserId: string): Promise<boolean> {
    const result = await db
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.customerUserId, customerUserId)));
    return (result.rowCount ?? 0) > 0;
  }

  async getShipmentByOfficeAndTracking(officeId: string, trackingNumber: string): Promise<Shipment | undefined> {
    const q = trackingNumber.trim();
    if (!q) return undefined;
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    const [row] = await db
      .select()
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), shipmentTrackingMatch(q)))
      .orderBy(desc(shipments.bookedAt))
      .limit(1);
    return row;
  }

  async getShipmentByTracking(trackingNumber: string): Promise<Shipment | undefined> {
    const q = trackingNumber.trim();
    if (!q) return undefined;
    await ensureXgooOrderIdColumns();
    await ensureHubBookingColumns();
    const [row] = await db
      .select()
      .from(shipments)
      .where(shipmentTrackingMatch(q))
      .orderBy(desc(shipments.bookedAt))
      .limit(1);
    return row;
  }

  async getBookingRequestByOfficeAndRequestNumber(officeId: string, rawRequestNumber: string): Promise<BookingRequest | undefined> {
    await ensureBookingPackageColumns();
    await ensureXgooOrderIdColumns();
    const normalized = rawRequestNumber.trim().replace(/^#/, "").toUpperCase();
    if (!normalized) return undefined;
    const [row] = await db
      .select()
      .from(bookingRequests)
      .where(
        and(
          eq(bookingRequests.officeId, officeId),
          or(eq(bookingRequests.requestNumber, normalized), ilike(bookingRequests.xgooOrderId, normalized)),
        ),
      )
      .limit(1);
    return row;
  }

  async backfillPublicSlugs(): Promise<void> {
    const officesWithoutSlug = await db.select().from(offices).where(sql`${offices.publicSlug} IS NULL`);
    for (const office of officesWithoutSlug) {
      const slug = await this.generateUniqueSlug(office.name || "office");
      await db.update(offices).set({ publicSlug: slug }).where(eq(offices.id, office.id));
    }
    if (officesWithoutSlug.length > 0) {
      console.log(`Backfilled publicSlug for ${officesWithoutSlug.length} office(s)`);
    }
  }

  private async loadBranchWithAreas(branchId: string): Promise<BranchWithServiceAreas | undefined> {
    const [branch] = await db.select().from(branches).where(eq(branches.id, branchId));
    if (!branch) return undefined;
    const serviceAreas = await db
      .select()
      .from(branchServiceAreas)
      .where(eq(branchServiceAreas.branchId, branchId))
      .orderBy(asc(branchServiceAreas.pincode));
    return { ...branch, serviceAreas };
  }

  async getBranchesByOffice(officeId: string): Promise<BranchWithServiceAreas[]> {
    await ensureHubServiceAreaColumns();
    const branchRows = await db
      .select()
      .from(branches)
      .where(eq(branches.officeId, officeId))
      .orderBy(desc(branches.isPrimary), asc(branches.name));
    const result: BranchWithServiceAreas[] = [];
    for (const branch of branchRows) {
      const serviceAreas = await db
        .select()
        .from(branchServiceAreas)
        .where(eq(branchServiceAreas.branchId, branch.id))
        .orderBy(asc(branchServiceAreas.pincode));
      result.push({ ...branch, serviceAreas });
    }
    return result;
  }

  async getBranch(id: string): Promise<BranchWithServiceAreas | undefined> {
    return this.loadBranchWithAreas(id);
  }

  async createRelocationRequest(request: InsertStoreRelocationRequest): Promise<StoreRelocationRequest> {
    await ensureStoreRelocationTable();
    const [created] = await db.insert(storeRelocationRequests).values(request).returning();
    return created;
  }

  async getOpenRelocationRequest(branchId: string): Promise<StoreRelocationRequest | undefined> {
    await ensureStoreRelocationTable();
    const [row] = await db
      .select()
      .from(storeRelocationRequests)
      .where(
        and(
          eq(storeRelocationRequests.branchId, branchId),
          or(eq(storeRelocationRequests.status, "pending"), eq(storeRelocationRequests.status, "approved")),
        ),
      )
      .orderBy(desc(storeRelocationRequests.createdAt))
      .limit(1);
    return row;
  }

  async getRelocationRequest(id: string): Promise<StoreRelocationRequest | undefined> {
    await ensureStoreRelocationTable();
    const [row] = await db.select().from(storeRelocationRequests).where(eq(storeRelocationRequests.id, id)).limit(1);
    return row;
  }

  async listRelocationRequests(officeId: string, status?: string): Promise<StoreRelocationRequest[]> {
    await ensureStoreRelocationTable();
    const rows = await db
      .select()
      .from(storeRelocationRequests)
      .where(
        status
          ? and(eq(storeRelocationRequests.officeId, officeId), eq(storeRelocationRequests.status, status))
          : eq(storeRelocationRequests.officeId, officeId),
      )
      .orderBy(desc(storeRelocationRequests.createdAt));
    return rows;
  }

  async updateRelocationRequest(
    id: string,
    data: Partial<StoreRelocationRequest>,
  ): Promise<StoreRelocationRequest | undefined> {
    await ensureStoreRelocationTable();
    const [updated] = await db
      .update(storeRelocationRequests)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(storeRelocationRequests.id, id))
      .returning();
    return updated;
  }

  async ensureDefaultBranchForOffice(office: Office): Promise<Branch> {
    const existing = await db
      .select()
      .from(branches)
      .where(eq(branches.officeId, office.id))
      .limit(1);
    if (existing.length > 0) return existing[0];

    const [branch] = await db
      .insert(branches)
      .values({
        officeId: office.id,
        name: office.name || "Main Branch",
        address: office.address,
        city: office.city,
        state: office.state,
        pincode: office.pincode,
        phone: office.phone,
        email: office.email,
        isPrimary: true,
        isActive: true,
      })
      .returning();

    if (office.pincode) {
      try {
        const coords = await geocodeIndianPincode(office.pincode);
        await db.insert(branchServiceAreas).values({
          branchId: branch.id,
          pincode: normalizePincode(office.pincode),
          radiusKm: "25",
          centerLat: coords ? String(coords.lat) : null,
          centerLng: coords ? String(coords.lng) : null,
          label: "Primary service area",
        });
      } catch (geoErr) {
        console.warn("Could not geocode branch pincode:", geoErr);
        await db.insert(branchServiceAreas).values({
          branchId: branch.id,
          pincode: normalizePincode(office.pincode),
          radiusKm: "25",
          label: "Primary service area",
        });
      }
    }

    return branch;
  }

  async backfillBranches(): Promise<void> {
    const allOffices = await db.select().from(offices);
    let count = 0;
    for (const office of allOffices) {
      const [existing] = await db
        .select()
        .from(branches)
        .where(eq(branches.officeId, office.id))
        .limit(1);
      if (!existing) {
        await this.ensureDefaultBranchForOffice(office);
        count++;
      }
    }
    if (count > 0) {
      console.log(`Created default branch for ${count} office(s)`);
    }
  }

  async createBranch(branch: InsertBranch): Promise<Branch> {
    if (branch.isPrimary) {
      await db
        .update(branches)
        .set({ isPrimary: false })
        .where(eq(branches.officeId, branch.officeId));
    }
    const [created] = await db.insert(branches).values(branch).returning();
    return created;
  }

  async updateBranch(id: string, data: Partial<InsertBranch>): Promise<Branch | undefined> {
    const [existing] = await db.select().from(branches).where(eq(branches.id, id));
    if (!existing) return undefined;

    if (data.isPrimary) {
      await db
        .update(branches)
        .set({ isPrimary: false })
        .where(eq(branches.officeId, existing.officeId));
    }

    const [updated] = await db
      .update(branches)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(branches.id, id))
      .returning();
    return updated;
  }

  async deleteBranch(id: string): Promise<boolean> {
    const [branch] = await db.select().from(branches).where(eq(branches.id, id));
    if (!branch) return false;

    const officeBranches = await db
      .select()
      .from(branches)
      .where(eq(branches.officeId, branch.officeId));
    if (officeBranches.length <= 1) return false;

    if (branch.isPrimary) {
      const next = officeBranches.find((b) => b.id !== id);
      if (next) {
        await db.update(branches).set({ isPrimary: true }).where(eq(branches.id, next.id));
      }
    }

    await db.delete(branches).where(eq(branches.id, id));
    return true;
  }

  async createBranchServiceArea(area: InsertBranchServiceArea): Promise<BranchServiceArea> {
    const pincode = normalizePincode(area.pincode);
    let centerLat = area.centerLat;
    let centerLng = area.centerLng;
    if (!centerLat || !centerLng) {
      const coords = await geocodeIndianPincode(pincode);
      if (coords) {
        centerLat = String(coords.lat);
        centerLng = String(coords.lng);
      }
    }
    const [created] = await db
      .insert(branchServiceAreas)
      .values({
        ...area,
        pincode,
        centerLat,
        centerLng,
      })
      .returning();
    return created;
  }

  async updateBranchServiceArea(
    id: string,
    data: Partial<InsertBranchServiceArea>,
  ): Promise<BranchServiceArea | undefined> {
    const patch = { ...data };
    if (patch.pincode) {
      patch.pincode = normalizePincode(patch.pincode);
      const coords = await geocodeIndianPincode(patch.pincode);
      if (coords) {
        patch.centerLat = String(coords.lat);
        patch.centerLng = String(coords.lng);
      }
    }
    const [updated] = await db
      .update(branchServiceAreas)
      .set(patch)
      .where(eq(branchServiceAreas.id, id))
      .returning();
    return updated;
  }

  async deleteBranchServiceArea(id: string): Promise<boolean> {
    const deleted = await db
      .delete(branchServiceAreas)
      .where(eq(branchServiceAreas.id, id))
      .returning();
    return deleted.length > 0;
  }

  async findBranchForPickup(
    officeId: string,
    options: { pincode?: string | null; lat?: number | null; lng?: number | null },
  ): Promise<Branch | undefined> {
    const branchList = await this.getBranchesByOffice(officeId);
    const activeBranches = branchList.filter((b) => b.isActive);
    if (!activeBranches.length) return undefined;

    const pincode = options.pincode ? normalizePincode(options.pincode) : "";
    let pickupLat = options.lat ?? null;
    let pickupLng = options.lng ?? null;

    if ((pickupLat == null || pickupLng == null) && pincode.length === 6) {
      const coords = await geocodeIndianPincode(pincode);
      if (coords) {
        pickupLat = coords.lat;
        pickupLng = coords.lng;
      }
    }

    type Match = { branch: Branch; distance: number; exact: boolean };
    const matches: Match[] = [];

    for (const branch of activeBranches) {
      const hubLat = branch.lat != null ? parseFloat(String(branch.lat)) : NaN;
      const hubLng = branch.lng != null ? parseFloat(String(branch.lng)) : NaN;
      const hubRadius = parseFloat(String(branch.serviceRadiusKm || "13"));
      if (
        pickupLat != null &&
        pickupLng != null &&
        Number.isFinite(hubLat) &&
        Number.isFinite(hubLng) &&
        Number.isFinite(hubRadius) &&
        hubRadius > 0
      ) {
        const dist = distanceKm(pickupLat, pickupLng, hubLat, hubLng);
        if (dist <= hubRadius) {
          matches.push({ branch, distance: dist, exact: false });
        }
      }

      for (const area of branch.serviceAreas) {
        const areaPincode = normalizePincode(area.pincode);
        if (pincode && areaPincode === pincode) {
          matches.push({ branch, distance: 0, exact: true });
          continue;
        }

        const radius = parseFloat(area.radiusKm || "0");
        if (radius > 0 && pickupLat != null && pickupLng != null && area.centerLat && area.centerLng) {
          const dist = distanceKm(
            pickupLat,
            pickupLng,
            parseFloat(area.centerLat),
            parseFloat(area.centerLng),
          );
          if (dist <= radius) {
            matches.push({ branch, distance: dist, exact: false });
          }
        }
      }
    }

    if (!matches.length) {
      const primary = activeBranches.find((b) => b.isPrimary);
      return primary || activeBranches[0];
    }

    matches.sort((a, b) => {
      if (a.exact !== b.exact) return a.exact ? -1 : 1;
      return a.distance - b.distance;
    });
    return matches[0].branch;
  }

  // Office lookup by slug
  async getOfficeBySlug(slug: string): Promise<Office | undefined> {
    const [office] = await db.select().from(offices).where(eq(offices.publicSlug, slug));
    return office;
  }

  async getDefaultBookingOffice(): Promise<Office | undefined> {
    const canonicalOfficeId = process.env.XGOO_CANONICAL_OFFICE_ID?.trim();
    if (canonicalOfficeId) {
      const [office] = await db
        .select()
        .from(offices)
        .where(eq(offices.id, canonicalOfficeId))
        .limit(1);
      if (office) return office;
    }

    const envSlug = process.env.DEFAULT_OFFICE_SLUG?.trim();
    if (envSlug) {
      const office = await this.getOfficeBySlug(envSlug);
      if (office) return office;
    }

    const withSlug = await db
      .select({
        office: offices,
        bookingCount: count(bookingRequests.id),
      })
      .from(offices)
      .leftJoin(bookingRequests, eq(bookingRequests.officeId, offices.id))
      .where(isNotNull(offices.publicSlug))
      .groupBy(offices.id)
      .orderBy(desc(count(bookingRequests.id)), desc(offices.createdAt));

    if (withSlug.length === 0) return undefined;
    if (withSlug.length === 1) return withSlug[0].office;

    // Use the established operational office, not a newly-created empty
    // placeholder. This keeps customer apps and the Staff Portal in one tenant.
    const activeOffice = withSlug.find(
      ({ office, bookingCount }) =>
        Number(bookingCount) > 0 &&
        office.publicSlug !== "demo-office" &&
        !/^demo/i.test(office.name || ""),
    );
    if (activeOffice) return activeOffice.office;

    // Prefer a real tenant office over seed/demo placeholders when /book has no slug.
    const preferred = withSlug.find(
      ({ office }) =>
        office.publicSlug !== "demo-office" &&
        office.name !== "My Courier Office" &&
        !/^demo/i.test(office.name || ""),
    );
    return preferred?.office || withSlug[0].office;
  }

  // Dashboard stats
  async getDashboardStats(
    officeId: string,
    branchId?: string | null,
    filters?: ShipmentAnalyticsFilters,
  ): Promise<DashboardStatsPayload> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const defaultFrom = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}-01`;
    const defaultTo = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const from = filters?.from || defaultFrom;
    const to = filters?.to || defaultTo;
    const { fromDate, toDate } = parseDayBounds(from, to);
    const prior = priorAnalyticsDateRange(from, to);
    const { fromDate: priorFrom, toDate: priorTo } = parseDayBounds(prior.from, prior.to);

    const storeScope = officeAndStore(shipments.officeId, officeId, shipments.branchId, branchId);
    const dimFilters = {
      partnerId: filters?.partnerId,
      shipmentType: filters?.shipmentType,
      importSource: filters?.importSource,
    };
    const periodRevenueWhere = and(
      storeScope,
      gte(shipments.bookedAt, fromDate),
      lte(shipments.bookedAt, toDate),
      ...shipmentAnalyticsConditions({ ...dimFilters, excludeCancelled: true }),
    );
    const periodStatusWhere = and(
      storeScope,
      gte(shipments.bookedAt, fromDate),
      lte(shipments.bookedAt, toDate),
      ...shipmentAnalyticsConditions(dimFilters),
    );
    const priorWhere = and(
      storeScope,
      gte(shipments.bookedAt, priorFrom),
      lte(shipments.bookedAt, priorTo),
      ...shipmentAnalyticsConditions({ ...dimFilters, excludeCancelled: true }),
    );
    const todayWhere = and(
      storeScope,
      gte(shipments.bookedAt, today),
      lte(shipments.bookedAt, todayEnd),
      ...shipmentAnalyticsConditions({ ...dimFilters, excludeCancelled: true }),
    );

    const [periodStats] = await db
      .select({
        count: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(periodRevenueWhere);

    const [priorStats] = await db
      .select({
        count: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(priorWhere);

    const [todayStats] = await db
      .select({
        count: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(todayWhere);

    const statusResults = await db
      .select({
        status: shipments.status,
        count: count(),
      })
      .from(shipments)
      .where(periodStatusWhere)
      .groupBy(shipments.status);

    const statusCounts: Record<string, number> = {
      booked: 0,
      picked_up: 0,
      in_transit: 0,
      delivered: 0,
      cancelled: 0,
    };
    statusResults.forEach((row) => {
      statusCounts[row.status] = row.count;
    });

    const typeResults = await db
      .select({
        key: shipments.shipmentType,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(periodRevenueWhere)
      .groupBy(shipments.shipmentType);

    const sourceResults = await db
      .select({
        key: shipments.importSource,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(periodRevenueWhere)
      .groupBy(shipments.importSource);

    const partnerResults = await db
      .select({
        partnerId: courierPartners.id,
        partnerName: courierPartners.name,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .innerJoin(courierPartners, eq(shipments.courierPartnerId, courierPartners.id))
      .where(periodRevenueWhere)
      .groupBy(courierPartners.id, courierPartners.name)
      .orderBy(desc(sum(shipments.totalAmount)))
      .limit(8);

    const pendingPayments = await db
      .select({
        total: sum(shipments.totalAmount),
      })
      .from(shipments)
      .leftJoin(payments, eq(shipments.id, payments.shipmentId))
      .where(
        and(
          storeScope,
          ne(shipments.status, "cancelled"),
          sql`${payments.id} IS NULL OR ${payments.paymentStatus} = 'pending'`,
        ),
      );

    const requestScope = officeAndStore(
      bookingRequests.officeId,
      officeId,
      bookingRequests.branchId,
      branchId,
    );

    const pendingRequests = await db
      .select({ count: count() })
      .from(bookingRequests)
      .where(and(requestScope, eq(bookingRequests.status, "pending")));

    const todayRequests = await db
      .select({ count: count() })
      .from(bookingRequests)
      .where(
        and(
          requestScope,
          gte(bookingRequests.createdAt, today),
          lte(bookingRequests.createdAt, todayEnd),
        ),
      );

    const periodBookings = periodStats?.count || 0;
    const periodRevenue = periodStats?.revenue || "0";
    const shipmentTypeLabels: Record<string, string> = {
      domestic: "Domestic",
      international: "International",
    };
    const importSourceLabels: Record<string, string> = {
      hub: "Hub booked",
      delhivery: "Delhivery",
      world_first: "World First",
    };

    return {
      period: {
        from,
        to,
        bookings: periodBookings,
        revenue: periodRevenue,
        avgBookingValue: moneyRatio(periodRevenue, periodBookings),
        delivered: statusCounts.delivered || 0,
        inTransit: (statusCounts.in_transit || 0) + (statusCounts.picked_up || 0),
      },
      compare: {
        from: prior.from,
        to: prior.to,
        bookings: priorStats?.count || 0,
        revenue: priorStats?.revenue || "0",
      },
      todayBookings: todayStats?.count || 0,
      todayRevenue: todayStats?.revenue || "0",
      pendingPayments: pendingPayments[0]?.total || "0",
      pendingBookingRequests: pendingRequests[0]?.count || 0,
      todayBookingRequests: todayRequests[0]?.count || 0,
      statusCounts,
      byShipmentType: typeResults.map((row) => ({
        key: row.key || "domestic",
        label: shipmentTypeLabels[row.key || ""] || row.key || "Other",
        bookings: row.bookings,
        revenue: row.revenue || "0",
      })),
      byImportSource: sourceResults.map((row) => ({
        key: row.key || "hub",
        label: importSourceLabels[row.key || ""] || row.key || "Other",
        bookings: row.bookings,
        revenue: row.revenue || "0",
      })),
      byPartner: partnerResults.map((row) => ({
        partnerId: row.partnerId,
        partnerName: row.partnerName,
        bookings: row.bookings,
        revenue: row.revenue || "0",
      })),
    };
  }

  async getStoreRevenueSummaries(officeId: string) {
    const storeList = await this.getBranchesByOffice(officeId);
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const periodTotals = async (from: Date) =>
      db
        .select({
          branchId: shipments.branchId,
          bookings: count(),
          revenue: sum(shipments.totalAmount),
        })
        .from(shipments)
        .where(
          and(
            eq(shipments.officeId, officeId),
            gte(shipments.bookedAt, from),
            lte(shipments.bookedAt, todayEnd),
          ),
        )
        .groupBy(shipments.branchId);

    const [todayRows, weekRows, monthRows] = await Promise.all([
      periodTotals(todayStart),
      periodTotals(weekStart),
      periodTotals(monthStart),
    ]);

    const toMap = (rows: typeof todayRows) => {
      const map = new Map<string, { bookings: number; revenue: string }>();
      for (const row of rows) {
        map.set(row.branchId || "__unassigned__", {
          bookings: row.bookings,
          revenue: row.revenue || "0",
        });
      }
      return map;
    };

    const todayMap = toMap(todayRows);
    const weekMap = toMap(weekRows);
    const monthMap = toMap(monthRows);
    const primaryId = storeList.find((store) => store.isPrimary)?.id;

    const pick = (
      map: Map<string, { bookings: number; revenue: string }>,
      storeId: string,
    ) => {
      const direct = map.get(storeId);
      if (direct) return direct;
      if (storeId === primaryId) return map.get("__unassigned__") || { bookings: 0, revenue: "0" };
      return { bookings: 0, revenue: "0" };
    };

    return storeList.map((store) => {
      const today = pick(todayMap, store.id);
      const week = pick(weekMap, store.id);
      const month = pick(monthMap, store.id);
      return {
        id: store.id,
        name: store.name,
        city: store.city,
        address: store.address,
        pincode: store.pincode,
        lat: store.lat,
        lng: store.lng,
        serviceRadiusKm: store.serviceRadiusKm,
        isActive: store.isActive,
        isPrimary: store.isPrimary,
        todayBookings: today.bookings,
        todayRevenue: today.revenue,
        weekBookings: week.bookings,
        weekRevenue: week.revenue,
        monthBookings: month.bookings,
        monthRevenue: month.revenue,
      };
    });
  }

  // Reports
  async getReportData(
    officeId: string,
    from: string,
    to: string,
    branchId?: string | null,
    filters?: Omit<ShipmentAnalyticsFilters, "from" | "to">,
  ): Promise<{
    dateWise: Array<{ date: string; bookings: number; revenue: string }>;
    customerWise: Array<{ customerId: string; customerName: string; bookings: number; revenue: string }>;
    partnerWise: Array<{ partnerId: string; partnerName: string; bookings: number; revenue: string }>;
    summary: { totalBookings: number; totalRevenue: string; avgBookingValue: string; topPartner: string; topCustomer: string };
  }> {
    const { fromDate, toDate } = parseDayBounds(from, to);
    const storeScope = officeAndStore(shipments.officeId, officeId, shipments.branchId, branchId);
    const inRange = and(
      storeScope,
      gte(shipments.bookedAt, fromDate),
      lte(shipments.bookedAt, toDate),
      ...shipmentAnalyticsConditions({
        partnerId: filters?.partnerId,
        shipmentType: filters?.shipmentType,
        importSource: filters?.importSource,
        excludeCancelled: true,
      }),
    );

    // Date-wise
    const dateWise = await db
      .select({
        date: sql<string>`DATE(${shipments.bookedAt})`,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(inRange)
      .groupBy(sql`DATE(${shipments.bookedAt})`)
      .orderBy(desc(sql`DATE(${shipments.bookedAt})`));

    // Customer-wise
    const customerWise = await db
      .select({
        customerId: customers.id,
        customerName: customers.name,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .innerJoin(customers, eq(shipments.customerId, customers.id))
      .where(inRange)
      .groupBy(customers.id, customers.name)
      .orderBy(desc(sum(shipments.totalAmount)));

    // Partner-wise
    const partnerWise = await db
      .select({
        partnerId: courierPartners.id,
        partnerName: courierPartners.name,
        bookings: count(),
        revenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .innerJoin(courierPartners, eq(shipments.courierPartnerId, courierPartners.id))
      .where(inRange)
      .groupBy(courierPartners.id, courierPartners.name)
      .orderBy(desc(sum(shipments.totalAmount)));

    // Summary
    const summaryData = await db
      .select({
        totalBookings: count(),
        totalRevenue: sum(shipments.totalAmount),
      })
      .from(shipments)
      .where(inRange);

    const totalBookings = summaryData[0]?.totalBookings || 0;
    const totalRevenue = summaryData[0]?.totalRevenue || "0";
    const avgBookingValue = moneyRatio(totalRevenue, totalBookings);

    return {
      dateWise: dateWise.map((d) => ({
        date: d.date,
        bookings: d.bookings,
        revenue: d.revenue || "0",
      })),
      customerWise: customerWise.map((c) => ({
        customerId: c.customerId,
        customerName: c.customerName,
        bookings: c.bookings,
        revenue: c.revenue || "0",
      })),
      partnerWise: partnerWise.map((p) => ({
        partnerId: p.partnerId,
        partnerName: p.partnerName,
        bookings: p.bookings,
        revenue: p.revenue || "0",
      })),
      summary: {
        totalBookings,
        totalRevenue,
        avgBookingValue,
        topPartner: partnerWise[0]?.partnerName || "-",
        topCustomer: customerWise[0]?.customerName || "-",
      },
    };
  }

  // Seed data
  async getDemoDataStatus(officeId: string): Promise<{
    hasDemoData: boolean;
    counts: {
      partners: number;
      customers: number;
      shipments: number;
      quotations: number;
      bookingRequests: number;
    };
  }> {
    const [partnersRow] = await db
      .select({ count: count() })
      .from(courierPartners)
      .where(and(eq(courierPartners.officeId, officeId), eq(courierPartners.isDemo, true)));
    const [customersRow] = await db
      .select({ count: count() })
      .from(customers)
      .where(and(eq(customers.officeId, officeId), eq(customers.isDemo, true)));
    const [shipmentsRow] = await db
      .select({ count: count() })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.isDemo, true)));
    const [quotationsRow] = await db
      .select({ count: count() })
      .from(quotations)
      .where(and(eq(quotations.officeId, officeId), eq(quotations.isDemo, true)));
    const [bookingRequestsRow] = await db
      .select({ count: count() })
      .from(bookingRequests)
      .where(and(eq(bookingRequests.officeId, officeId), eq(bookingRequests.isDemo, true)));

    const counts = {
      partners: partnersRow?.count || 0,
      customers: customersRow?.count || 0,
      shipments: shipmentsRow?.count || 0,
      quotations: quotationsRow?.count || 0,
      bookingRequests: bookingRequestsRow?.count || 0,
    };

    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { hasDemoData: total > 0, counts };
  }

  async clearDemoData(officeId: string): Promise<void> {
    const demoShipments = await db
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.isDemo, true)));
    const shipmentIds = demoShipments.map((s) => s.id);

    if (shipmentIds.length > 0) {
      const jobs = await db
        .select({ id: bookingJobs.id })
        .from(bookingJobs)
        .where(inArray(bookingJobs.shipmentId, shipmentIds));
      const jobIds = jobs.map((job) => job.id);
      if (jobIds.length > 0) {
        await db.delete(bookingEvents).where(inArray(bookingEvents.jobId, jobIds));
      }
      await db.delete(bookingEvents).where(inArray(bookingEvents.shipmentId, shipmentIds));
      await db.delete(bookingJobs).where(inArray(bookingJobs.shipmentId, shipmentIds));
      await db.delete(payments).where(inArray(payments.shipmentId, shipmentIds));
      await ensureInvoiceColumns();
      await db.delete(invoiceItems).where(inArray(invoiceItems.shipmentId, shipmentIds));
      await db.delete(invoices).where(inArray(invoices.shipmentId, shipmentIds));
      await db
        .update(bookingRequests)
        .set({ convertedShipmentId: null })
        .where(inArray(bookingRequests.convertedShipmentId, shipmentIds));
    }

    await db
      .delete(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.isDemo, true)));
    await db
      .delete(bookingRequests)
      .where(and(eq(bookingRequests.officeId, officeId), eq(bookingRequests.isDemo, true)));
    await db
      .delete(quotations)
      .where(and(eq(quotations.officeId, officeId), eq(quotations.isDemo, true)));
    await db
      .delete(customers)
      .where(and(eq(customers.officeId, officeId), eq(customers.isDemo, true)));

    // Never delete partners still linked to live (non-demo) shipments — unmark them instead.
    const livePartnerRows = await db
      .select({ id: shipments.courierPartnerId })
      .from(shipments)
      .where(and(eq(shipments.officeId, officeId), eq(shipments.isDemo, false)));
    const livePartnerIds = new Set(
      livePartnerRows.map((row) => row.id).filter((id): id is string => Boolean(id)),
    );
    const demoPartners = await db
      .select({ id: courierPartners.id })
      .from(courierPartners)
      .where(and(eq(courierPartners.officeId, officeId), eq(courierPartners.isDemo, true)));
    const keepIds = demoPartners.filter((row) => livePartnerIds.has(row.id)).map((row) => row.id);
    const deleteIds = demoPartners.filter((row) => !livePartnerIds.has(row.id)).map((row) => row.id);
    if (keepIds.length > 0) {
      await db
        .update(courierPartners)
        .set({ isDemo: false, updatedAt: new Date() })
        .where(inArray(courierPartners.id, keepIds));
    }
    if (deleteIds.length > 0) {
      await db.delete(courierPartners).where(inArray(courierPartners.id, deleteIds));
    }
  }

  async seedData(officeId: string): Promise<void> {
    const status = await this.getDemoDataStatus(officeId);
    if (status.hasDemoData) return;

    // Seed courier partners
    const partnersData: InsertCourierPartner[] = [
      {
        officeId,
        name: "DTDC Express",
        code: "DTDC",
        contactPerson: "Rahul Sharma",
        phone: "9876543210",
        email: "dtdc@example.com",
        baseRateSurface: "50",
        ratePerKgSurface: "30",
        baseRateAir: "100",
        ratePerKgAir: "60",
        awbPrefix: "DT",
        isActive: true,
        isDemo: true,
      },
      {
        officeId,
        name: "FedEx India",
        code: "FEDEX",
        contactPerson: "Priya Patel",
        phone: "9876543211",
        email: "fedex@example.com",
        baseRateSurface: "80",
        ratePerKgSurface: "50",
        baseRateAir: "150",
        ratePerKgAir: "90",
        awbPrefix: "FX",
        isActive: true,
        isDemo: true,
      },
      {
        officeId,
        name: "Blue Dart",
        code: "BD",
        contactPerson: "Amit Kumar",
        phone: "9876543212",
        email: "bluedart@example.com",
        baseRateSurface: "60",
        ratePerKgSurface: "40",
        baseRateAir: "120",
        ratePerKgAir: "75",
        awbPrefix: "BD",
        isActive: true,
        isDemo: true,
      },
      {
        officeId,
        name: "Delhivery",
        code: "DEL",
        contactPerson: "Neha Singh",
        phone: "9876543213",
        email: "delhivery@example.com",
        baseRateSurface: "45",
        ratePerKgSurface: "25",
        baseRateAir: "90",
        ratePerKgAir: "55",
        bookingMethod: "api",
        awbPrefix: "DL",
        isActive: true,
        isDemo: true,
      },
    ];

    const createdPartners: CourierPartner[] = [];
    for (const partner of partnersData) {
      const created = await this.createPartner(partner);
      createdPartners.push(created);
    }

    // Seed customers
    const customersData: InsertCustomer[] = [
      {
        officeId,
        name: "Sharma Electronics",
        phone: "9812345670",
        email: "sharma.electronics@example.com",
        address: "123 Market Street, Sector 15",
        city: "Noida",
        state: "Uttar Pradesh",
        pincode: "201301",
        gstNumber: "09AAAAA0000A1Z5",
        customerType: "business",
        paymentType: "credit",
        creditLimit: "50000",
        isDemo: true,
      },
      {
        officeId,
        name: "Raj Enterprises",
        phone: "9812345671",
        email: "raj.enterprises@example.com",
        address: "456 Industrial Area, Phase 2",
        city: "Gurgaon",
        state: "Haryana",
        pincode: "122001",
        gstNumber: "06BBBBB0000B1Z5",
        customerType: "business",
        paymentType: "credit",
        creditLimit: "100000",
        isDemo: true,
      },
      {
        officeId,
        name: "Priya Gupta",
        phone: "9812345672",
        address: "789 Residential Colony",
        city: "Delhi",
        state: "Delhi",
        pincode: "110001",
        customerType: "walk_in",
        paymentType: "prepaid",
        isDemo: true,
      },
      {
        officeId,
        name: "Tech Solutions Pvt Ltd",
        phone: "9812345673",
        email: "info@techsolutions.com",
        address: "Tower A, IT Park",
        city: "Bangalore",
        state: "Karnataka",
        pincode: "560001",
        gstNumber: "29CCCCC0000C1Z5",
        customerType: "business",
        paymentType: "credit",
        creditLimit: "200000",
        isDemo: true,
      },
    ];

    const createdCustomers: Customer[] = [];
    for (const customer of customersData) {
      const created = await this.createCustomer(customer);
      createdCustomers.push(created);
    }

    // Seed shipments
    const now = new Date();
    const shipmentsData: InsertShipment[] = [
      {
        officeId,
        customerId: createdCustomers[0].id,
        courierPartnerId: createdPartners[0].id,
        awbNumber: "DT12345678",
        senderName: "Sharma Electronics",
        senderPhone: "9812345670",
        senderAddress: "123 Market Street, Sector 15",
        senderCity: "Noida",
        senderState: "Uttar Pradesh",
        senderPincode: "201301",
        receiverName: "ABC Traders",
        receiverPhone: "9898989898",
        receiverAddress: "Shop 45, Main Bazar",
        receiverCity: "Mumbai",
        receiverState: "Maharashtra",
        receiverPincode: "400001",
        weight: "2.5",
        serviceType: "surface",
        status: "delivered",
        baseAmount: "125",
        totalAmount: "125",
        bookedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
        deliveredAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
        isDemo: true,
      },
      {
        officeId,
        customerId: createdCustomers[1].id,
        courierPartnerId: createdPartners[1].id,
        awbNumber: "FX98765432",
        senderName: "Raj Enterprises",
        senderPhone: "9812345671",
        senderAddress: "456 Industrial Area",
        senderCity: "Gurgaon",
        senderState: "Haryana",
        senderPincode: "122001",
        receiverName: "XYZ Corporation",
        receiverPhone: "9797979797",
        receiverAddress: "Corporate Tower, Business District",
        receiverCity: "Chennai",
        receiverState: "Tamil Nadu",
        receiverPincode: "600001",
        weight: "5.0",
        serviceType: "air",
        status: "in_transit",
        baseAmount: "600",
        totalAmount: "600",
        bookedAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
        isDemo: true,
      },
      {
        officeId,
        customerId: createdCustomers[2].id,
        courierPartnerId: createdPartners[2].id,
        awbNumber: "BD55555555",
        senderName: "Priya Gupta",
        senderPhone: "9812345672",
        senderAddress: "789 Residential Colony",
        senderCity: "Delhi",
        senderState: "Delhi",
        senderPincode: "110001",
        receiverName: "Vikram Gupta",
        receiverPhone: "9696969696",
        receiverAddress: "456 Lake View Apartments",
        receiverCity: "Pune",
        receiverState: "Maharashtra",
        receiverPincode: "411001",
        weight: "1.0",
        serviceType: "surface",
        status: "picked_up",
        baseAmount: "100",
        totalAmount: "100",
        bookedAt: new Date(),
        pickedUpAt: new Date(),
        isDemo: true,
      },
      {
        officeId,
        customerId: createdCustomers[3].id,
        courierPartnerId: createdPartners[0].id,
        awbNumber: "DT11111111",
        senderName: "Tech Solutions",
        senderPhone: "9812345673",
        senderAddress: "Tower A, IT Park",
        senderCity: "Bangalore",
        senderState: "Karnataka",
        senderPincode: "560001",
        receiverName: "Global Tech",
        receiverPhone: "9595959595",
        receiverAddress: "Cyber Hub, Phase 3",
        receiverCity: "Hyderabad",
        receiverState: "Telangana",
        receiverPincode: "500001",
        weight: "3.0",
        serviceType: "air",
        status: "booked",
        baseAmount: "280",
        totalAmount: "280",
        bookedAt: new Date(),
        isDemo: true,
      },
      {
        officeId,
        courierPartnerId: createdPartners[3].id,
        senderName: "Walk-in Customer",
        senderPhone: "9999999999",
        senderAddress: "Local Address",
        senderCity: "Delhi",
        senderState: "Delhi",
        senderPincode: "110002",
        receiverName: "Quick Delivery",
        receiverPhone: "8888888888",
        receiverAddress: "Remote Location",
        receiverCity: "Jaipur",
        receiverState: "Rajasthan",
        receiverPincode: "302001",
        weight: "0.5",
        serviceType: "surface",
        status: "booked",
        baseAmount: "57.50",
        totalAmount: "57.50",
        bookedAt: new Date(),
        isDemo: true,
      },
    ];

    for (const shipment of shipmentsData) {
      await this.createShipment(shipment);
    }

    const quotationsData: InsertQuotation[] = [
      {
        officeId,
        customerName: "Demo Retail Store",
        customerPhone: "9876500001",
        customerEmail: "demo.retail@example.com",
        senderCity: "Hyderabad",
        senderState: "Telangana",
        senderPincode: "500001",
        receiverCity: "Chennai",
        receiverState: "Tamil Nadu",
        receiverPincode: "600001",
        weight: "8",
        numberOfPieces: 2,
        contentDescription: "Electronics sample",
        serviceType: "surface",
        courierPartnerId: createdPartners[3].id,
        baseAmount: "450",
        totalAmount: "450",
        status: "sent",
        isDemo: true,
      },
      {
        officeId,
        customerName: "Sample Exporter",
        customerPhone: "9876500002",
        senderCity: "Mumbai",
        senderState: "Maharashtra",
        senderPincode: "400001",
        receiverCity: "Dubai",
        receiverState: "UAE",
        receiverPincode: "00000",
        weight: "15",
        numberOfPieces: 1,
        contentDescription: "Documents",
        serviceType: "air",
        courierPartnerId: createdPartners[1].id,
        baseAmount: "3200",
        totalAmount: "3200",
        status: "draft",
        isDemo: true,
      },
    ];

    for (const quotation of quotationsData) {
      await this.createQuotation(quotation);
    }

    const bookingRequestsData: InsertBookingRequest[] = [
      {
        officeId,
        senderName: "Demo Portal User",
        senderPhone: "9876500003",
        senderEmail: "portal.demo@example.com",
        senderAddress: "12 Sample Street, Gachibowli",
        senderCity: "Hyderabad",
        senderState: "Telangana",
        senderPincode: "500032",
        receiverName: "Demo Receiver",
        receiverPhone: "9876500004",
        receiverAddress: "88 MG Road",
        receiverCity: "Bangalore",
        receiverState: "Karnataka",
        receiverPincode: "560001",
        weight: "3.5",
        numberOfPieces: 1,
        contentDescription: "Books",
        declaredValue: "1500",
        serviceType: "surface",
        courierPreference: "Delhivery",
        status: "pending",
        isDemo: true,
      },
      {
        officeId,
        senderName: "Walk-in Demo",
        senderPhone: "9876500005",
        senderAddress: "Counter booking sample",
        senderCity: "Delhi",
        senderState: "Delhi",
        senderPincode: "110001",
        receiverName: "Remote Demo",
        receiverPhone: "9876500006",
        receiverAddress: "Jaipur hub",
        receiverCity: "Jaipur",
        receiverState: "Rajasthan",
        receiverPincode: "302001",
        weight: "1",
        numberOfPieces: 1,
        serviceType: "surface",
        status: "pending",
        isDemo: true,
      },
    ];

    for (const request of bookingRequestsData) {
      await this.createBookingRequest(request);
    }
  }

  async getPickupPartnersByOffice(officeId: string, branchId?: string | null): Promise<PickupPartner[]> {
    return db
      .select()
      .from(pickupPartners)
      .where(
        branchId
          ? and(eq(pickupPartners.officeId, officeId), eq(pickupPartners.branchId, branchId))
          : eq(pickupPartners.officeId, officeId),
      )
      .orderBy(asc(pickupPartners.name));
  }

  async getPickupPartner(id: string): Promise<PickupPartner | undefined> {
    const [partner] = await db.select().from(pickupPartners).where(eq(pickupPartners.id, id));
    return partner;
  }

  async getPickupPartnerByPhone(officeId: string, phone: string): Promise<PickupPartner | undefined> {
    const digits = phone.replace(/\D/g, "");
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
    const [partner] = await db.select().from(pickupPartners).where(
      and(
        eq(pickupPartners.officeId, officeId),
        or(
          eq(pickupPartners.phone, phone),
          eq(pickupPartners.phone, last10),
          eq(pickupPartners.phone, digits),
        ),
      ),
    );
    return partner;
  }

  async createPickupPartner(partner: InsertPickupPartner): Promise<PickupPartner> {
    const [created] = await db.insert(pickupPartners).values(partner).returning();
    return created;
  }

  async updatePickupPartner(id: string, data: Partial<InsertPickupPartner>): Promise<PickupPartner | undefined> {
    const [updated] = await db
      .update(pickupPartners)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(pickupPartners.id, id))
      .returning();
    return updated;
  }

  async createPickupPartnerSession(session: InsertPickupPartnerSession): Promise<PickupPartnerSession> {
    const [created] = await db.insert(pickupPartnerSessions).values(session).returning();
    return created;
  }

  async getPickupPartnerSessionByToken(token: string): Promise<PickupPartnerSession | undefined> {
    const [session] = await db.select().from(pickupPartnerSessions).where(
      and(eq(pickupPartnerSessions.token, token), gte(pickupPartnerSessions.expiresAt, new Date())),
    );
    return session;
  }

  async deletePickupPartnerSession(token: string): Promise<boolean> {
    await db.delete(pickupPartnerSessions).where(eq(pickupPartnerSessions.token, token));
    return true;
  }

  async upsertPickupPartnerPushToken(
    partnerId: string,
    token: string,
    platform: string,
  ): Promise<PickupPartnerPushToken> {
    const [saved] = await db
      .insert(pickupPartnerPushTokens)
      .values({ partnerId, token, platform })
      .onConflictDoUpdate({
        target: pickupPartnerPushTokens.token,
        set: { partnerId, platform, updatedAt: new Date() },
      })
      .returning();
    return saved;
  }

  async getPickupPartnerPushTokens(partnerId: string): Promise<PickupPartnerPushToken[]> {
    return db.select().from(pickupPartnerPushTokens).where(eq(pickupPartnerPushTokens.partnerId, partnerId));
  }

  async getPickupJob(id: string): Promise<PickupJob | undefined> {
    const [job] = await db.select().from(pickupJobs).where(eq(pickupJobs.id, id));
    return job;
  }

  async getPickupJobByBookingRequest(bookingRequestId: string): Promise<PickupJob | undefined> {
    const [job] = await db
      .select()
      .from(pickupJobs)
      .where(eq(pickupJobs.bookingRequestId, bookingRequestId))
      .orderBy(desc(pickupJobs.createdAt))
      .limit(1);
    return job;
  }

  async getPickupJobsByPartner(partnerId: string): Promise<PickupJob[]> {
    return db
      .select()
      .from(pickupJobs)
      .where(eq(pickupJobs.partnerId, partnerId))
      .orderBy(desc(pickupJobs.createdAt));
  }

  async getPickupJobsByOffice(officeId: string, branchId?: string | null): Promise<PickupJob[]> {
    if (branchId === null) return [];
    return db
      .select()
      .from(pickupJobs)
      .where(officeAndStore(pickupJobs.officeId, officeId, pickupJobs.branchId, branchId))
      .orderBy(desc(pickupJobs.createdAt));
  }

  async createPickupJob(job: InsertPickupJob): Promise<PickupJob> {
    const [created] = await db.insert(pickupJobs).values(job).returning();
    return created;
  }

  async updatePickupJob(id: string, data: Partial<InsertPickupJob>): Promise<PickupJob | undefined> {
    const [updated] = await db
      .update(pickupJobs)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(pickupJobs.id, id))
      .returning();
    return updated;
  }

  async getQuotationByAcceptToken(token: string): Promise<Quotation | undefined> {
    const [quotation] = await db.select().from(quotations).where(eq(quotations.acceptToken, token));
    return quotation;
  }

  async getLatestSentQuotationByPhone(officeId: string, phone: string): Promise<Quotation | undefined> {
    const digits = phone.replace(/\D/g, "");
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
    const [quotation] = await db
      .select()
      .from(quotations)
      .where(
        and(
          eq(quotations.officeId, officeId),
          eq(quotations.status, "sent"),
          or(
            eq(quotations.customerPhone, phone),
            eq(quotations.customerPhone, last10),
            eq(quotations.customerPhone, digits),
          ),
        ),
      )
      .orderBy(desc(quotations.createdAt))
      .limit(1);
    return quotation;
  }

  async getPendingQuotationsForCustomer(customerUserId: string): Promise<Quotation[]> {
    const requests = await this.getBookingRequestsByCustomerUser(customerUserId);
    const requestIds = requests.map((request) => request.id);
    if (requestIds.length === 0) return [];
    return db
      .select()
      .from(quotations)
      .where(and(inArray(quotations.bookingRequestId, requestIds), eq(quotations.status, "sent")))
      .orderBy(desc(quotations.createdAt));
  }
}

export const storage = new DatabaseStorage();
