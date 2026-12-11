import { sql, relations } from "drizzle-orm";
import { pgTable, text, varchar, integer, decimal, timestamp, boolean, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export * from "./models/auth";
export * from "./models/chat";
export * from "./hub-staff";
import { users } from "./models/auth";

// Organization account. userId remains the Super Admin/owner identity.
export const offices = pgTable("offices", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 10 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 255 }),
  gstNumber: varchar("gst_number", { length: 20 }),
  logoUrl: varchar("logo_url", { length: 500 }),
  publicSlug: varchar("public_slug", { length: 50 }).unique(),
  documentSettings: jsonb("document_settings"),
  whatsappSettings: jsonb("whatsapp_settings"),
  pickupSettings: jsonb("pickup_settings"),
  appBannerSettings: jsonb("app_banner_settings"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_offices_slug").on(table.publicSlug),
]);

export const officesRelations = relations(offices, ({ many }) => ({
  customers: many(customers),
  courierPartners: many(courierPartners),
  shipments: many(shipments),
  branches: many(branches),
  members: many(officeMembers),
}));

// Operational branches under an organization
export const branches = pgTable("branches", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 10 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 255 }),
  lat: decimal("lat", { precision: 10, scale: 7 }),
  lng: decimal("lng", { precision: 10, scale: 7 }),
  serviceRadiusKm: decimal("service_radius_km", { precision: 8, scale: 2 }).default("13"),
  isPrimary: boolean("is_primary").default(false),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_branches_office").on(table.officeId),
]);

export const branchesRelations = relations(branches, ({ one, many }) => ({
  office: one(offices, {
    fields: [branches.officeId],
    references: [offices.id],
  }),
  serviceAreas: many(branchServiceAreas),
  members: many(officeMembers),
}));

// Staff identities sharing one organization. Authorization is database-backed;
// Supabase metadata is presentation-only and is not trusted for access control.
export const officeMembers = pgTable("office_members", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 255 }),
  role: varchar("role", { length: 30 }).notNull().default("staff"),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  branchId: varchar("branch_id").references(() => branches.id, { onDelete: "set null" }),
  invitedByUserId: varchar("invited_by_user_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_office_members_user").on(table.userId),
  uniqueIndex("uq_office_members_email").on(table.email),
  index("idx_office_members_office").on(table.officeId),
  index("idx_office_members_branch").on(table.branchId),
]);

export const officeMembersRelations = relations(officeMembers, ({ one }) => ({
  office: one(offices, {
    fields: [officeMembers.officeId],
    references: [offices.id],
  }),
  branch: one(branches, {
    fields: [officeMembers.branchId],
    references: [branches.id],
  }),
}));

// Pincodes (and optional radius) each branch serves
export const branchServiceAreas = pgTable("branch_service_areas", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  branchId: varchar("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
  pincode: varchar("pincode", { length: 10 }).notNull(),
  radiusKm: decimal("radius_km", { precision: 8, scale: 2 }).default("0"),
  centerLat: decimal("center_lat", { precision: 10, scale: 7 }),
  centerLng: decimal("center_lng", { precision: 10, scale: 7 }),
  label: varchar("label", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_branch_service_areas_branch").on(table.branchId),
  index("idx_branch_service_areas_pincode").on(table.pincode),
]);

export const branchServiceAreasRelations = relations(branchServiceAreas, ({ one }) => ({
  branch: one(branches, {
    fields: [branchServiceAreas.branchId],
    references: [branches.id],
  }),
}));

export const storeRelocationRequests = pgTable("store_relocation_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  branchId: varchar("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
  requestedByUserId: varchar("requested_by_user_id").notNull(),
  requestedByName: varchar("requested_by_name", { length: 255 }),
  reason: text("reason"),
  proposedAddress: text("proposed_address"),
  proposedCity: varchar("proposed_city", { length: 100 }),
  proposedState: varchar("proposed_state", { length: 100 }),
  proposedPincode: varchar("proposed_pincode", { length: 10 }),
  proposedLat: decimal("proposed_lat", { precision: 10, scale: 7 }),
  proposedLng: decimal("proposed_lng", { precision: 10, scale: 7 }),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedByUserId: varchar("reviewed_by_user_id"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_relocation_office").on(table.officeId),
  index("idx_relocation_branch").on(table.branchId),
  index("idx_relocation_status").on(table.status),
]);

export const bookingNumberSequences = pgTable("booking_number_sequences", {
  prefix: varchar("prefix", { length: 32 }).primaryKey(),
  nextSeq: integer("next_seq").notNull().default(1),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Customers table
export const customers = pgTable("customers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  branchId: varchar("branch_id"),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 255 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 10 }),
  gstNumber: varchar("gst_number", { length: 20 }),
  customerType: varchar("customer_type", { length: 20 }).notNull().default("walk_in"), // walk_in, business
  paymentType: varchar("payment_type", { length: 20 }).notNull().default("prepaid"), // prepaid, credit
  serviceOpted: varchar("service_opted", { length: 50 }),
  leadFrom: varchar("lead_from", { length: 50 }),
  serviceRequestMethod: varchar("service_request_method", { length: 50 }),
  creditLimit: decimal("credit_limit", { precision: 12, scale: 2 }).default("0"),
  creditBalance: decimal("credit_balance", { precision: 12, scale: 2 }).default("0"),
  isDemo: boolean("is_demo").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_customers_office").on(table.officeId),
  index("idx_customers_phone").on(table.phone),
]);

export const customersRelations = relations(customers, ({ one, many }) => ({
  office: one(offices, {
    fields: [customers.officeId],
    references: [offices.id],
  }),
  shipments: many(shipments),
}));

// Courier Partners table
export const courierPartners = pgTable("courier_partners", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 20 }).notNull(),
  contactPerson: varchar("contact_person", { length: 255 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 255 }),
  baseRateAir: decimal("base_rate_air", { precision: 10, scale: 2 }).default("0"),
  baseRateSurface: decimal("base_rate_surface", { precision: 10, scale: 2 }).default("0"),
  ratePerKgAir: decimal("rate_per_kg_air", { precision: 10, scale: 2 }).default("0"),
  ratePerKgSurface: decimal("rate_per_kg_surface", { precision: 10, scale: 2 }).default("0"),
  marginAmount: decimal("margin_amount", { precision: 10, scale: 2 }).default("0"),
  marginPercent: decimal("margin_percent", { precision: 6, scale: 2 }).default("0"),
  useTariffPricing: boolean("use_tariff_pricing").default(true),
  awbPrefix: varchar("awb_prefix", { length: 20 }),
  awbRangeStart: varchar("awb_range_start", { length: 50 }),
  awbRangeEnd: varchar("awb_range_end", { length: 50 }),
  portalUrl: varchar("portal_url", { length: 500 }),
  bookingMethod: varchar("booking_method", { length: 30 }).notNull().default("browser_automation"),
  automationEnabled: boolean("automation_enabled").default(true),
  isActive: boolean("is_active").default(true),
  isDemo: boolean("is_demo").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_courier_partners_office").on(table.officeId),
]);

export const courierPartnersRelations = relations(courierPartners, ({ one, many }) => ({
  office: one(offices, {
    fields: [courierPartners.officeId],
    references: [offices.id],
  }),
  shipments: many(shipments),
  tariffVersions: many(tariffVersions),
}));

// Tariff import cycles (typically refreshed every ~15 days)
export const tariffVersions = pgTable("tariff_versions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  courierPartnerId: varchar("courier_partner_id").references(() => courierPartners.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 255 }).notNull(),
  fileName: varchar("file_name", { length: 500 }),
  fileUrl: varchar("file_url", { length: 500 }),
  validFrom: timestamp("valid_from").notNull(),
  validTo: timestamp("valid_to"),
  status: varchar("status", { length: 20 }).notNull().default("draft"), // draft, active, expired, archived
  rowCount: integer("row_count").default(0),
  uploadedBy: varchar("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  columnConfig: jsonb("column_config").default({}),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_tariff_versions_office").on(table.officeId),
  index("idx_tariff_versions_partner").on(table.courierPartnerId),
  index("idx_tariff_versions_status").on(table.status),
]);

export const tariffVersionsRelations = relations(tariffVersions, ({ one, many }) => ({
  office: one(offices, {
    fields: [tariffVersions.officeId],
    references: [offices.id],
  }),
  courierPartner: one(courierPartners, {
    fields: [tariffVersions.courierPartnerId],
    references: [courierPartners.id],
  }),
  rateRows: many(tariffRateRows),
}));

// Parsed tariff rows from bulk uploads
export const tariffRateRows = pgTable("tariff_rate_rows", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tariffVersionId: varchar("tariff_version_id").notNull().references(() => tariffVersions.id, { onDelete: "cascade" }),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  courierPartnerId: varchar("courier_partner_id").notNull().references(() => courierPartners.id, { onDelete: "cascade" }),
  serviceType: varchar("service_type", { length: 20 }).notNull().default("surface"),
  originPincode: varchar("origin_pincode", { length: 10 }),
  destinationPincode: varchar("destination_pincode", { length: 10 }),
  originZone: varchar("origin_zone", { length: 50 }),
  destinationZone: varchar("destination_zone", { length: 50 }),
  weightMin: decimal("weight_min", { precision: 10, scale: 2 }).notNull().default("0"),
  weightMax: decimal("weight_max", { precision: 10, scale: 2 }).notNull().default("999"),
  tariffAmount: decimal("tariff_amount", { precision: 12, scale: 2 }).notNull(),
  shipmentType: varchar("shipment_type", { length: 30 }).default("domestic"),
  originCountry: varchar("origin_country", { length: 100 }).default("IN"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  fixedMargin: decimal("fixed_margin", { precision: 12, scale: 2 }).default("0"),
  percentageMargin: decimal("percentage_margin", { precision: 8, scale: 2 }).default("0"),
  affiliateMargin: decimal("affiliate_margin", { precision: 12, scale: 2 }).default("0"),
  offerDiscount: decimal("offer_discount", { precision: 12, scale: 2 }).default("0"),
  fuelCharge: decimal("fuel_charge", { precision: 12, scale: 2 }).default("0"),
  handlingCharge: decimal("handling_charge", { precision: 12, scale: 2 }).default("0"),
  insuranceCharge: decimal("insurance_charge", { precision: 12, scale: 2 }).default("0"),
  remoteAreaCharge: decimal("remote_area_charge", { precision: 12, scale: 2 }).default("0"),
  gst: decimal("gst", { precision: 12, scale: 2 }).default("0"),
  customerPrice: decimal("customer_price", { precision: 12, scale: 2 }).default("0"),
  transitDays: integer("transit_days"),
  isActive: boolean("is_active").default(true),
  notes: text("notes"),
  customFields: jsonb("custom_fields").default({}),
  updatedAt: timestamp("updated_at").defaultNow(),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_tariff_rate_rows_version").on(table.tariffVersionId),
  index("idx_tariff_rate_rows_partner").on(table.courierPartnerId),
  index("idx_tariff_rate_rows_lookup").on(table.officeId, table.courierPartnerId, table.serviceType),
]);

export const tariffRateRowsRelations = relations(tariffRateRows, ({ one }) => ({
  tariffVersion: one(tariffVersions, {
    fields: [tariffRateRows.tariffVersionId],
    references: [tariffVersions.id],
  }),
  courierPartner: one(courierPartners, {
    fields: [tariffRateRows.courierPartnerId],
    references: [courierPartners.id],
  }),
}));

// Shipments table
export const shipments = pgTable("shipments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  branchId: varchar("branch_id").references(() => branches.id),
  /** Legacy address-book link; prefer bookedByCustomerId (shipper) for Hub tracking. */
  customerId: varchar("customer_id").references(() => customers.id),
  /**
   * Shipper / From — the person or business who asked XGoo for courier service
   * (who is sending the parcel). XGoo is the courier service provider, not the sender.
   * Individual vs business is on customers.customer_type.
   */
  bookedByCustomerId: varchar("booked_by_customer_id").references(() => customers.id, { onDelete: "set null" }),
  /**
   * Consignee / To — the person or business receiving the parcel.
   * Saved separately from the shipper so both parties can be tracked later.
   */
  receiverCustomerId: varchar("receiver_customer_id").references(() => customers.id, { onDelete: "set null" }),
  courierPartnerId: varchar("courier_partner_id").references(() => courierPartners.id),
  bookingNumber: varchar("booking_number", { length: 50 }).notNull(),
  awbNumber: varchar("awb_number", { length: 100 }),
  externalAwb: varchar("external_awb", { length: 100 }),
  partnerSyncStatus: varchar("partner_sync_status", { length: 20 }).notNull().default("pending"),
  partnerSyncError: text("partner_sync_error"),
  partnerSyncedAt: timestamp("partner_synced_at"),
  /** hub = created in XGoo; delhivery / world_first = pulled from courier API */
  importSource: varchar("import_source", { length: 30 }).notNull().default("hub"),
  xgooOrderId: varchar("xgoo_order_id", { length: 32 }),
  shipmentType: varchar("shipment_type", { length: 30 }).notNull().default("domestic"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  pickupLocationName: varchar("pickup_location_name", { length: 500 }),
  channelOrderId: varchar("channel_order_id", { length: 100 }),
  orderDate: varchar("order_date", { length: 10 }),

  // Sender details
  senderName: varchar("sender_name", { length: 255 }).notNull(),
  senderPhone: varchar("sender_phone", { length: 20 }).notNull(),
  senderEmail: varchar("sender_email", { length: 255 }),
  senderAlternatePhone: varchar("sender_alternate_phone", { length: 20 }),
  senderAddress: text("sender_address").notNull(),
  senderAddressLine2: text("sender_address_line2"),
  senderLandmark: text("sender_landmark"),
  senderCity: varchar("sender_city", { length: 100 }),
  senderState: varchar("sender_state", { length: 100 }),
  senderPincode: varchar("sender_pincode", { length: 20 }),
  senderCountry: varchar("sender_country", { length: 100 }),
  senderContactName: varchar("sender_contact_name", { length: 255 }),
  
  // Receiver details
  receiverName: varchar("receiver_name", { length: 255 }).notNull(),
  receiverPhone: varchar("receiver_phone", { length: 20 }).notNull(),
  receiverEmail: varchar("receiver_email", { length: 255 }),
  receiverAlternatePhone: varchar("receiver_alternate_phone", { length: 20 }),
  receiverAddress: text("receiver_address").notNull(),
  receiverAddressLine2: text("receiver_address_line2"),
  receiverLandmark: text("receiver_landmark"),
  receiverCity: varchar("receiver_city", { length: 100 }),
  receiverState: varchar("receiver_state", { length: 100 }),
  receiverPincode: varchar("receiver_pincode", { length: 20 }),
  receiverCountry: varchar("receiver_country", { length: 100 }),
  receiverContactName: varchar("receiver_contact_name", { length: 255 }),
  
  // Package details
  weight: decimal("weight", { precision: 10, scale: 2 }).notNull(),
  length: decimal("length", { precision: 10, scale: 2 }),
  width: decimal("width", { precision: 10, scale: 2 }),
  height: decimal("height", { precision: 10, scale: 2 }),
  volumetricWeight: decimal("volumetric_weight", { precision: 10, scale: 2 }),
  chargeableWeight: decimal("chargeable_weight", { precision: 10, scale: 2 }),
  numberOfPieces: integer("number_of_pieces").default(1),
  contentDescription: text("content_description"),
  declaredValue: decimal("declared_value", { precision: 12, scale: 2 }),
  packagePhotoUrls: text("package_photo_urls").array(),
  packages: jsonb("packages"),
  products: jsonb("products"),

  orderPaymentType: varchar("order_payment_type", { length: 20 }).notNull().default("prepaid"),
  collectableAmount: decimal("collectable_amount", { precision: 12, scale: 2 }),
  shippingCharges: decimal("shipping_charges", { precision: 12, scale: 2 }),
  giftwrapCharges: decimal("giftwrap_charges", { precision: 12, scale: 2 }),
  transactionCharges: decimal("transaction_charges", { precision: 12, scale: 2 }),
  resellerName: varchar("reseller_name", { length: 255 }),
  partnerProduct: varchar("partner_product", { length: 100 }),
  partnerVendor: varchar("partner_vendor", { length: 100 }),
  partnerService: varchar("partner_service", { length: 100 }),
  originCode: varchar("origin_code", { length: 20 }),
  destinationCode: varchar("destination_code", { length: 20 }),

  customsDocumentType: varchar("customs_document_type", { length: 20 }),
  incoTerms: varchar("inco_terms", { length: 20 }),
  invoiceNumber: varchar("invoice_number", { length: 100 }),
  invoiceDate: varchar("invoice_date", { length: 10 }),
  currency: varchar("currency", { length: 10 }),
  gstin: varchar("gstin", { length: 20 }),
  iec: varchar("iec", { length: 20 }),
  ioss: varchar("ioss", { length: 40 }),
  eori: varchar("eori", { length: 40 }),
  shipmentPurpose: varchar("shipment_purpose", { length: 100 }),
  /** What is inside: general goods, documents, or medicine (medical shipment). */
  contentCategory: varchar("content_category", { length: 20 }).notNull().default("general"),
  
  // Service details
  serviceType: varchar("service_type", { length: 20 }).notNull().default("surface"), // air, surface
  status: varchar("status", { length: 30 }).notNull().default("booked"), // booked, picked_up, in_transit, delivered, cancelled
  
  // Billing
  baseAmount: decimal("base_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  additionalCharges: decimal("additional_charges", { precision: 12, scale: 2 }).default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).default("0"),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  isDemo: boolean("is_demo").default(false),
  
  bookedAt: timestamp("booked_at").defaultNow(),
  pickedUpAt: timestamp("picked_up_at"),
  deliveredAt: timestamp("delivered_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_shipments_office").on(table.officeId),
  index("idx_shipments_customer").on(table.customerId),
  index("idx_shipments_booked_by_customer").on(table.bookedByCustomerId),
  index("idx_shipments_receiver_customer").on(table.receiverCustomerId),
  index("idx_shipments_partner").on(table.courierPartnerId),
  index("idx_shipments_booking").on(table.bookingNumber),
  index("idx_shipments_awb").on(table.awbNumber),
  index("idx_shipments_status").on(table.status),
  index("idx_shipments_booked_at").on(table.bookedAt),
  index("idx_shipments_xgoo_order_id").on(table.xgooOrderId),
]);

export const shipmentsRelations = relations(shipments, ({ one, many }) => ({
  office: one(offices, {
    fields: [shipments.officeId],
    references: [offices.id],
  }),
  customer: one(customers, {
    fields: [shipments.customerId],
    references: [customers.id],
  }),
  courierPartner: one(courierPartners, {
    fields: [shipments.courierPartnerId],
    references: [courierPartners.id],
  }),
  payments: many(payments),
  invoice: one(invoices),
}));

export const bookingJobs = pgTable("booking_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  shipmentId: varchar("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  courierPartnerId: varchar("courier_partner_id").references(() => courierPartners.id, { onDelete: "set null" }),
  status: varchar("status", { length: 30 }).notNull().default("draft"),
  bookingMethod: varchar("booking_method", { length: 30 }).notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  error: text("error"),
  actionRequiredReason: text("action_required_reason"),
  nextAction: varchar("next_action", { length: 40 }),
  awbNumber: varchar("awb_number", { length: 100 }),
  bookingReference: varchar("booking_reference", { length: 100 }),
  /** Delhivery S3 pre-signed packing-slip URLs exceed 500 chars. */
  labelUrl: text("label_url"),
  operatorUserId: varchar("operator_user_id"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_booking_jobs_shipment").on(table.shipmentId),
  index("idx_booking_jobs_office").on(table.officeId),
  index("idx_booking_jobs_status").on(table.status),
]);

export const bookingEvents = pgTable("booking_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  jobId: varchar("job_id").notNull().references(() => bookingJobs.id, { onDelete: "cascade" }),
  shipmentId: varchar("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  level: varchar("level", { length: 10 }).notNull().default("info"),
  step: varchar("step", { length: 80 }).notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_booking_events_job").on(table.jobId),
  index("idx_booking_events_shipment").on(table.shipmentId),
]);

export const bookingJobsRelations = relations(bookingJobs, ({ one, many }) => ({
  office: one(offices, {
    fields: [bookingJobs.officeId],
    references: [offices.id],
  }),
  shipment: one(shipments, {
    fields: [bookingJobs.shipmentId],
    references: [shipments.id],
  }),
  courierPartner: one(courierPartners, {
    fields: [bookingJobs.courierPartnerId],
    references: [courierPartners.id],
  }),
  events: many(bookingEvents),
}));

export const bookingEventsRelations = relations(bookingEvents, ({ one }) => ({
  job: one(bookingJobs, {
    fields: [bookingEvents.jobId],
    references: [bookingJobs.id],
  }),
  shipment: one(shipments, {
    fields: [bookingEvents.shipmentId],
    references: [shipments.id],
  }),
}));

// Payments table
export const payments = pgTable("payments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  shipmentId: varchar("shipment_id").references(() => shipments.id),
  quotationId: varchar("quotation_id"),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  paymentMode: varchar("payment_mode", { length: 30 }).notNull(), // cash, upi, bank_transfer, credit
  paymentStatus: varchar("payment_status", { length: 20 }).notNull().default("pending"), // pending, completed, failed
  transactionReference: varchar("transaction_reference", { length: 100 }),
  settlementId: varchar("settlement_id"),
  notes: text("notes"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_payments_shipment").on(table.shipmentId),
  index("idx_payments_quotation").on(table.quotationId),
  index("idx_payments_status").on(table.paymentStatus),
  index("idx_payments_settlement").on(table.settlementId),
]);

export const paymentsRelations = relations(payments, ({ one }) => ({
  shipment: one(shipments, {
    fields: [payments.shipmentId],
    references: [shipments.id],
  }),
}));

// Invoices table
// invoiceType "shipment": one invoice per shipment (shipmentId set).
// invoiceType "consolidated": one invoice for a customer / business over a billing period;
// shipmentId is null and the shipments are listed in invoice_items (one line each).
export const invoices = pgTable("invoices", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  shipmentId: varchar("shipment_id").references(() => shipments.id),
  invoiceType: varchar("invoice_type", { length: 20 }).notNull().default("shipment"), // shipment, consolidated
  officeId: varchar("office_id").references(() => offices.id),
  branchId: varchar("branch_id"),
  /** Bill-to customer (individual or business) for consolidated invoices. */
  customerId: varchar("customer_id").references(() => customers.id, { onDelete: "set null" }),
  /** Snapshot of who was billed, so the invoice never changes if the customer is edited later. */
  billTo: jsonb("bill_to"),
  periodStart: timestamp("period_start"),
  periodEnd: timestamp("period_end"),
  status: varchar("status", { length: 20 }).notNull().default("issued"), // issued, cancelled
  notes: text("notes"),
  createdByUserId: varchar("created_by_user_id"),
  invoiceNumber: varchar("invoice_number", { length: 50 }).notNull(),
  invoiceDate: timestamp("invoice_date").defaultNow(),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull(),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).default("0"),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull(),
  /** Editable charges on consolidated invoices (see shared/invoice-charges.ts). Null = defaults. */
  fuelMode: varchar("fuel_mode", { length: 10 }),
  fuelValue: decimal("fuel_value", { precision: 12, scale: 2 }),
  fuelAmount: decimal("fuel_amount", { precision: 12, scale: 2 }).default("0"),
  gstMode: varchar("gst_mode", { length: 10 }),
  gstValue: decimal("gst_value", { precision: 12, scale: 2 }),
  /** regular | sez_lut | sez_igst (shared/invoice-charges.ts SUPPLY_TYPES). */
  supplyType: varchar("supply_type", { length: 20 }).default("regular"),
  lutNumber: varchar("lut_number", { length: 60 }),
  pdfUrl: varchar("pdf_url", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_invoices_shipment").on(table.shipmentId),
  index("idx_invoices_number").on(table.invoiceNumber),
  index("idx_invoices_office_type").on(table.officeId, table.invoiceType),
  index("idx_invoices_customer").on(table.customerId),
]);

/** One line per shipment on a consolidated invoice (amounts are a snapshot at invoice time). */
export const invoiceItems = pgTable("invoice_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  invoiceId: varchar("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  shipmentId: varchar("shipment_id").notNull().references(() => shipments.id),
  position: integer("position").notNull().default(0),
  bookingNumber: varchar("booking_number", { length: 50 }).notNull(),
  awbNumber: varchar("awb_number", { length: 100 }),
  shippedAt: timestamp("shipped_at"),
  origin: varchar("origin", { length: 255 }),
  destination: varchar("destination", { length: 255 }),
  receiverName: varchar("receiver_name", { length: 255 }),
  weight: decimal("weight", { precision: 10, scale: 2 }),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  /** Set when the invoice is cancelled, which frees the shipment to be billed again. */
  isVoid: boolean("is_void").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_invoice_items_invoice").on(table.invoiceId),
  // A shipment can be on only one live consolidated invoice — nothing is billed twice.
  uniqueIndex("uq_invoice_items_active_shipment").on(table.shipmentId).where(sql`is_void = false`),
]);

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  shipment: one(shipments, {
    fields: [invoices.shipmentId],
    references: [shipments.id],
  }),
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  items: many(invoiceItems),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  shipment: one(shipments, {
    fields: [invoiceItems.shipmentId],
    references: [shipments.id],
  }),
}));

// Quotations table
export const quotations = pgTable("quotations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  quotationNumber: varchar("quotation_number", { length: 50 }).notNull(),
  customerName: varchar("customer_name", { length: 255 }).notNull(),
  customerPhone: varchar("customer_phone", { length: 20 }),
  customerEmail: varchar("customer_email", { length: 255 }),
  
  // Sender details
  senderCity: varchar("sender_city", { length: 100 }),
  senderState: varchar("sender_state", { length: 100 }),
  senderPincode: varchar("sender_pincode", { length: 10 }),
  
  // Receiver details
  receiverCity: varchar("receiver_city", { length: 100 }),
  receiverState: varchar("receiver_state", { length: 100 }),
  receiverPincode: varchar("receiver_pincode", { length: 10 }),
  
  // Package details
  weight: decimal("weight", { precision: 10, scale: 2 }).notNull(),
  numberOfPieces: integer("number_of_pieces").default(1),
  contentDescription: text("content_description"),
  declaredValue: decimal("declared_value", { precision: 12, scale: 2 }),
  
  // Service details
  serviceType: varchar("service_type", { length: 20 }).notNull().default("surface"),
  courierPartnerId: varchar("courier_partner_id").references(() => courierPartners.id),
  
  // Pricing
  baseAmount: decimal("base_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  additionalCharges: decimal("additional_charges", { precision: 12, scale: 2 }).default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).default("0"),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  
  // Status
  status: varchar("status", { length: 20 }).notNull().default("draft"), // draft, sent, accepted, rejected, expired
  validUntil: timestamp("valid_until"),
  notes: text("notes"),
  isDemo: boolean("is_demo").default(false),
  bookingRequestId: varchar("booking_request_id"),
  pickupJobId: varchar("pickup_job_id"),
  acceptToken: varchar("accept_token", { length: 255 }),
  acceptedAt: timestamp("accepted_at"),
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_quotations_office").on(table.officeId),
  index("idx_quotations_number").on(table.quotationNumber),
  index("idx_quotations_status").on(table.status),
  uniqueIndex("uq_quotations_accept_token").on(table.acceptToken),
  index("idx_quotations_booking_request").on(table.bookingRequestId),
  index("idx_quotations_pickup_job").on(table.pickupJobId),
]);

export const quotationsRelations = relations(quotations, ({ one }) => ({
  office: one(offices, {
    fields: [quotations.officeId],
    references: [offices.id],
  }),
  courierPartner: one(courierPartners, {
    fields: [quotations.courierPartnerId],
    references: [courierPartners.id],
  }),
}));

// Booking Requests table - for public booking submissions
export const bookingRequests = pgTable("booking_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  branchId: varchar("branch_id").references(() => branches.id),
  requestNumber: varchar("request_number", { length: 50 }).notNull(),
  xgooOrderId: varchar("xgoo_order_id", { length: 32 }),
  
  // Sender details
  senderName: varchar("sender_name", { length: 255 }).notNull(),
  senderPhone: varchar("sender_phone", { length: 20 }).notNull(),
  senderEmail: varchar("sender_email", { length: 255 }),
  senderAddress: text("sender_address").notNull(),
  senderAddressLine2: text("sender_address_line2"),
  senderCity: varchar("sender_city", { length: 100 }),
  senderState: varchar("sender_state", { length: 100 }),
  senderPincode: varchar("sender_pincode", { length: 20 }),
  
  // Receiver details
  receiverName: varchar("receiver_name", { length: 255 }).notNull(),
  receiverPhone: varchar("receiver_phone", { length: 20 }).notNull(),
  receiverAddress: text("receiver_address").notNull(),
  receiverAddressLine2: text("receiver_address_line2"),
  receiverCity: varchar("receiver_city", { length: 100 }),
  receiverState: varchar("receiver_state", { length: 100 }),
  receiverPincode: varchar("receiver_pincode", { length: 20 }),
  
  // Package details
  weight: decimal("weight", { precision: 10, scale: 2 }),
  numberOfPieces: integer("number_of_pieces").default(1),
  contentDescription: text("content_description"),
  declaredValue: decimal("declared_value", { precision: 12, scale: 2 }),
  packageLength: decimal("package_length", { precision: 10, scale: 2 }),
  packageWidth: decimal("package_width", { precision: 10, scale: 2 }),
  packageHeight: decimal("package_height", { precision: 10, scale: 2 }),
  packageItems: text("package_items").array(),
  
  packagePhotoUrls: text("package_photo_urls").array(),
  
  // Service preference
  serviceType: varchar("service_type", { length: 20 }).default("surface"),
  courierPreference: varchar("courier_preference", { length: 255 }),
  // domestic | international
  shipmentType: varchar("shipment_type", { length: 30 }).notNull().default("domestic"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  
  // Pickup location
  pickupLat: decimal("pickup_lat", { precision: 10, scale: 7 }),
  pickupLng: decimal("pickup_lng", { precision: 10, scale: 7 }),
  pickupLocationName: varchar("pickup_location_name", { length: 500 }),
  pickupDate: varchar("pickup_date", { length: 10 }),
  pickupTimeSlot: varchar("pickup_time_slot", { length: 40 }),
  
  // Customer user link
  customerUserId: varchar("customer_user_id").references(() => customerUsers.id),
  referralCode: varchar("referral_code", { length: 16 }),
  referredByPartnerId: varchar("referred_by_partner_id"),

  // Origin channel: mobile_android, mobile_ios, whatsapp, in_store,
  // website, customer_portal, b2b_daily, phone, partner_api, or legacy.
  source: varchar("source", { length: 30 }).notNull().default("legacy"),
  
  // Status
  status: varchar("status", { length: 20 }).notNull().default("pending"), // pending, reviewed, approved, rejected, converted
  notes: text("notes"),
  // Follow-up after the call (Enquiries page)
  staffNotes: text("staff_notes"),
  agreedPrice: decimal("agreed_price", { precision: 12, scale: 2 }),
  neededBy: varchar("needed_by", { length: 60 }),
  confirmationStatus: varchar("confirmation_status", { length: 20 }),
  confirmationSentAt: timestamp("confirmation_sent_at"),
  confirmationError: text("confirmation_error"),
  // Staff member responsible for following up this enquiry
  assignedStaffId: varchar("assigned_staff_id"),
  assignedStaffName: varchar("assigned_staff_name", { length: 160 }),
  assignedAt: timestamp("assigned_at"),
  // Follow-up reminder ("call me on the 20th"); open while follow_up_done_at is null
  followUpAt: timestamp("follow_up_at", { withTimezone: true }),
  followUpAllDay: boolean("follow_up_all_day").notNull().default(false),
  followUpNote: varchar("follow_up_note", { length: 500 }),
  followUpSetByName: varchar("follow_up_set_by_name", { length: 160 }),
  followUpSetAt: timestamp("follow_up_set_at", { withTimezone: true }),
  followUpDoneAt: timestamp("follow_up_done_at", { withTimezone: true }),
  followUpDoneByName: varchar("follow_up_done_by_name", { length: 160 }),
  convertedShipmentId: varchar("converted_shipment_id").references(() => shipments.id),
  isDemo: boolean("is_demo").default(false),
  
  createdAt: timestamp("created_at").defaultNow(),
  reviewedAt: timestamp("reviewed_at"),
}, (table) => [
  index("idx_booking_requests_office").on(table.officeId),
  index("idx_booking_requests_status").on(table.status),
  index("idx_booking_requests_number").on(table.requestNumber),
  index("idx_booking_requests_customer_user").on(table.customerUserId),
  index("idx_booking_requests_xgoo_order_id").on(table.xgooOrderId),
]);

export const bookingRequestsRelations = relations(bookingRequests, ({ one }) => ({
  office: one(offices, {
    fields: [bookingRequests.officeId],
    references: [offices.id],
  }),
  convertedShipment: one(shipments, {
    fields: [bookingRequests.convertedShipmentId],
    references: [shipments.id],
  }),
}));

// Customer Users table - for public portal registration
export const customerUsers = pgTable("customer_users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 255 }),
  googleId: varchar("google_id", { length: 255 }),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  // individual = mobile OTP; business = email / phone / Google
  accountType: varchar("account_type", { length: 20 }).notNull().default("individual"),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 10 }),
  defaultPickupLat: decimal("default_pickup_lat", { precision: 10, scale: 7 }),
  defaultPickupLng: decimal("default_pickup_lng", { precision: 10, scale: 7 }),
  referredByPartnerId: varchar("referred_by_partner_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_customer_users_office").on(table.officeId),
  index("idx_customer_users_phone").on(table.phone),
  index("idx_customer_users_email").on(table.email),
  index("idx_customer_users_google").on(table.googleId),
]);

export const customerUsersRelations = relations(customerUsers, ({ one, many }) => ({
  office: one(offices, {
    fields: [customerUsers.officeId],
    references: [offices.id],
  }),
  addresses: many(customerAddresses),
  pushTokens: many(customerPushTokens),
  notifications: many(customerNotifications),
}));

// Saved addresses for customer portal users
export const customerAddresses = pgTable("customer_addresses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  label: varchar("label", { length: 100 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  address: text("address").notNull(),
  addressLine2: text("address_line2"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 20 }),
  lat: decimal("lat", { precision: 10, scale: 7 }),
  lng: decimal("lng", { precision: 10, scale: 7 }),
  addressType: varchar("address_type", { length: 20 }).notNull().default("sender"),
  isDefault: boolean("is_default").default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_customer_addresses_user").on(table.customerUserId),
]);

export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [customerAddresses.customerUserId],
    references: [customerUsers.id],
  }),
}));

export const businessProfiles = pgTable("business_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  companyName: varchar("company_name", { length: 255 }).notNull().default(""),
  storeName: varchar("store_name", { length: 255 }).notNull().default(""),
  storeType: varchar("store_type", { length: 50 }).notNull().default(""),
  gstNumber: varchar("gst_number", { length: 20 }),
  verificationStatus: varchar("verification_status", { length: 20 }).notNull().default("pending"),
  verificationNote: text("verification_note"),
  verifiedAt: timestamp("verified_at"),
  verifiedByUserId: varchar("verified_by_user_id"),
  pickupAddress: text("pickup_address").notNull().default(""),
  pickupCity: varchar("pickup_city", { length: 100 }),
  pickupState: varchar("pickup_state", { length: 100 }),
  pickupPincode: varchar("pickup_pincode", { length: 10 }),
  pickupLat: decimal("pickup_lat", { precision: 10, scale: 7 }),
  pickupLng: decimal("pickup_lng", { precision: 10, scale: 7 }),
  pickupTimeSlot: varchar("pickup_time_slot", { length: 40 }),
  pickupPhone: varchar("pickup_phone", { length: 20 }),
  pickupStyle: varchar("pickup_style", { length: 20 }).notNull().default("standing"),
  billingCycle: varchar("billing_cycle", { length: 20 }).notNull().default("weekly"),
  logoUrl: varchar("logo_url", { length: 500 }),
  weekdays: jsonb("weekdays").notNull().default(sql`'{"sun":false,"mon":true,"tue":true,"wed":true,"thu":true,"fri":true,"sat":true}'::jsonb`),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("idx_business_profiles_user").on(table.customerUserId),
]);

export const businessDestinations = pgTable("business_destinations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  address: text("address").notNull(),
  addressLine2: text("address_line2"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 100 }),
  pincode: varchar("pincode", { length: 20 }),
  shipmentType: varchar("shipment_type", { length: 30 }).notNull().default("domestic"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  notes: text("notes"),
  recurring: boolean("recurring").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_business_destinations_user").on(table.customerUserId),
]);

export const businessDailyJobs = pgTable("business_daily_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  destinationId: varchar("destination_id").references(() => businessDestinations.id),
  jobDate: varchar("job_date", { length: 10 }).notNull(),
  receiverName: varchar("receiver_name", { length: 255 }).notNull(),
  receiverPhone: varchar("receiver_phone", { length: 20 }).notNull(),
  receiverAddress: text("receiver_address").notNull(),
  receiverAddressLine2: text("receiver_address_line2"),
  receiverCity: varchar("receiver_city", { length: 100 }),
  receiverState: varchar("receiver_state", { length: 100 }),
  receiverPincode: varchar("receiver_pincode", { length: 20 }),
  shipmentType: varchar("shipment_type", { length: 30 }).notNull().default("domestic"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  weight: decimal("weight", { precision: 10, scale: 2 }).default("1"),
  numberOfPieces: integer("number_of_pieces").notNull().default(1),
  contentDescription: text("content_description").notNull().default("Daily courier"),
  xgooOrderId: varchar("xgoo_order_id", { length: 32 }),
  status: varchar("status", { length: 20 }).notNull().default("planned"),
  bookingRequestId: varchar("booking_request_id").references(() => bookingRequests.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_business_daily_jobs_user_date").on(table.customerUserId, table.jobDate),
]);

export const businessOrders = pgTable("business_orders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  destinationId: varchar("destination_id").references(() => businessDestinations.id),
  channel: varchar("channel", { length: 20 }).notNull().default("whatsapp"),
  receiverName: varchar("receiver_name", { length: 255 }).notNull(),
  receiverPhone: varchar("receiver_phone", { length: 20 }).notNull(),
  receiverAddress: text("receiver_address").notNull(),
  receiverAddressLine2: text("receiver_address_line2"),
  receiverCity: varchar("receiver_city", { length: 100 }),
  receiverState: varchar("receiver_state", { length: 100 }),
  receiverPincode: varchar("receiver_pincode", { length: 20 }),
  shipmentType: varchar("shipment_type", { length: 30 }).notNull().default("domestic"),
  destinationCountry: varchar("destination_country", { length: 100 }),
  contentDescription: text("content_description").notNull().default("Store order"),
  weight: decimal("weight", { precision: 10, scale: 2 }).default("1"),
  numberOfPieces: integer("number_of_pieces").notNull().default(1),
  notes: text("notes"),
  xgooOrderId: varchar("xgoo_order_id", { length: 32 }),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  dailyJobId: varchar("daily_job_id").references(() => businessDailyJobs.id),
  bookingRequestId: varchar("booking_request_id").references(() => bookingRequests.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_business_orders_user").on(table.customerUserId),
  index("idx_business_orders_status").on(table.status),
  index("idx_business_orders_xgoo_order_id").on(table.xgooOrderId),
]);

export const businessSettlements = pgTable("business_settlements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  billingCycle: varchar("billing_cycle", { length: 20 }).notNull(),
  periodStart: timestamp("period_start").notNull(),
  periodEnd: timestamp("period_end").notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  shipmentCount: integer("shipment_count").notNull().default(0),
  paymentMode: varchar("payment_mode", { length: 30 }).notNull(),
  paymentStatus: varchar("payment_status", { length: 20 }).notNull().default("completed"),
  transactionReference: varchar("transaction_reference", { length: 100 }),
  notes: text("notes"),
  paidAt: timestamp("paid_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_business_settlements_user").on(table.customerUserId),
]);

export const businessProfilesRelations = relations(businessProfiles, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [businessProfiles.customerUserId],
    references: [customerUsers.id],
  }),
}));

export const businessDestinationsRelations = relations(businessDestinations, ({ one, many }) => ({
  customerUser: one(customerUsers, {
    fields: [businessDestinations.customerUserId],
    references: [customerUsers.id],
  }),
  dailyJobs: many(businessDailyJobs),
}));

export const businessDailyJobsRelations = relations(businessDailyJobs, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [businessDailyJobs.customerUserId],
    references: [customerUsers.id],
  }),
  destination: one(businessDestinations, {
    fields: [businessDailyJobs.destinationId],
    references: [businessDestinations.id],
  }),
  bookingRequest: one(bookingRequests, {
    fields: [businessDailyJobs.bookingRequestId],
    references: [bookingRequests.id],
  }),
}));

// Customer Sessions table
export const customerOtps = pgTable("customer_otps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  purpose: varchar("purpose", { length: 20 }).notNull(),
  codeHash: varchar("code_hash", { length: 255 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_customer_otps_lookup").on(table.officeId, table.phone, table.purpose),
]);

export const customerSessions = pgTable("customer_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_customer_sessions_token").on(table.token),
  index("idx_customer_sessions_user").on(table.customerUserId),
]);

export const customerSessionsRelations = relations(customerSessions, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [customerSessions.customerUserId],
    references: [customerUsers.id],
  }),
}));

export const customerPushTokens = pgTable("customer_push_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull(),
  platform: varchar("platform", { length: 20 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_customer_push_tokens_token").on(table.token),
  index("idx_customer_push_tokens_user").on(table.customerUserId),
]);

export const customerPushTokensRelations = relations(customerPushTokens, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [customerPushTokens.customerUserId],
    references: [customerUsers.id],
  }),
}));

export const customerNotifications = pgTable("customer_notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body").notNull(),
  type: varchar("type", { length: 40 }).notNull().default("general"),
  data: jsonb("data"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_customer_notifications_user").on(table.customerUserId),
  index("idx_customer_notifications_created").on(table.createdAt),
]);

export const customerNotificationsRelations = relations(customerNotifications, ({ one }) => ({
  customerUser: one(customerUsers, {
    fields: [customerNotifications.customerUserId],
    references: [customerUsers.id],
  }),
}));

export const PICKUP_JOB_STATUSES = [
  "unassigned",
  "assigned",
  "accepted",
  "en_route",
  "arrived",
  "inspected",
  "quote_sent",
  "quote_accepted",
  "packed",
  "at_hub",
  "awb_created",
  "completed",
  "declined",
  "cancelled",
] as const;

export type PickupJobStatus = (typeof PICKUP_JOB_STATUSES)[number];

export const PICKUP_GOVT_ID_TYPES = ["aadhaar", "pan", "driving_license", "voter_id"] as const;
export type PickupGovtIdType = (typeof PICKUP_GOVT_ID_TYPES)[number];

export const PICKUP_SIGNUP_SOURCES = ["hub", "self"] as const;
export type PickupSignupSource = (typeof PICKUP_SIGNUP_SOURCES)[number];

export const pickupPartners = pgTable("pickup_partners", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  branchId: varchar("branch_id").references(() => branches.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }),
  address: text("address"),
  govtIdType: varchar("govt_id_type", { length: 40 }),
  govtIdNumber: varchar("govt_id_number", { length: 80 }),
  govtIdDocumentUrl: text("govt_id_document_url"),
  signupSource: varchar("signup_source", { length: 20 }).notNull().default("hub"),
  status: varchar("status", { length: 20 }).notNull().default("active"), // pending, active, inactive
  availability: varchar("availability", { length: 20 }).notNull().default("offline"),
  lastAssignedAt: timestamp("last_assigned_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_pickup_partners_office_phone").on(table.officeId, table.phone),
  index("idx_pickup_partners_office").on(table.officeId),
  index("idx_pickup_partners_branch").on(table.branchId),
  index("idx_pickup_partners_availability").on(table.officeId, table.status, table.availability),
]);

export const pickupPartnerSessions = pgTable("pickup_partner_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  partnerId: varchar("partner_id").notNull().references(() => pickupPartners.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_pickup_partner_sessions_token").on(table.token),
  index("idx_pickup_partner_sessions_partner").on(table.partnerId),
]);

export const pickupPartnerPushTokens = pgTable("pickup_partner_push_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  partnerId: varchar("partner_id").notNull().references(() => pickupPartners.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull(),
  platform: varchar("platform", { length: 20 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_pickup_partner_push_tokens_token").on(table.token),
  index("idx_pickup_partner_push_tokens_partner").on(table.partnerId),
]);

export const pickupJobs = pgTable("pickup_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  branchId: varchar("branch_id").references(() => branches.id, { onDelete: "set null" }),
  bookingRequestId: varchar("booking_request_id").notNull().references(() => bookingRequests.id, { onDelete: "cascade" }),
  partnerId: varchar("partner_id").references(() => pickupPartners.id, { onDelete: "set null" }),
  quotationId: varchar("quotation_id"),
  shipmentId: varchar("shipment_id").references(() => shipments.id, { onDelete: "set null" }),
  status: varchar("status", { length: 30 }).notNull().default("unassigned"),
  actualWeight: decimal("actual_weight", { precision: 10, scale: 2 }),
  actualPieces: integer("actual_pieces"),
  actualContents: text("actual_contents"),
  inspectionNotes: text("inspection_notes"),
  inspectionPhotoUrls: text("inspection_photo_urls").array(),
  awbNumber: varchar("awb_number", { length: 100 }),
  assignedAt: timestamp("assigned_at"),
  acceptedAt: timestamp("accepted_at"),
  enRouteAt: timestamp("en_route_at"),
  arrivedAt: timestamp("arrived_at"),
  inspectedAt: timestamp("inspected_at"),
  quoteSentAt: timestamp("quote_sent_at"),
  quoteAcceptedAt: timestamp("quote_accepted_at"),
  packedAt: timestamp("packed_at"),
  awbCreatedAt: timestamp("awb_created_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_pickup_jobs_office").on(table.officeId),
  index("idx_pickup_jobs_partner").on(table.partnerId),
  index("idx_pickup_jobs_booking_request").on(table.bookingRequestId),
  index("idx_pickup_jobs_status").on(table.status),
]);

export const pickupPartnersRelations = relations(pickupPartners, ({ one, many }) => ({
  office: one(offices, {
    fields: [pickupPartners.officeId],
    references: [offices.id],
  }),
  branch: one(branches, {
    fields: [pickupPartners.branchId],
    references: [branches.id],
  }),
  sessions: many(pickupPartnerSessions),
  jobs: many(pickupJobs),
}));

export const pickupPartnerSessionsRelations = relations(pickupPartnerSessions, ({ one }) => ({
  partner: one(pickupPartners, {
    fields: [pickupPartnerSessions.partnerId],
    references: [pickupPartners.id],
  }),
}));

export const pickupPartnerPushTokensRelations = relations(pickupPartnerPushTokens, ({ one }) => ({
  partner: one(pickupPartners, {
    fields: [pickupPartnerPushTokens.partnerId],
    references: [pickupPartners.id],
  }),
}));

export const pickupFuelRates = pgTable("pickup_fuel_rates", {
  officeId: varchar("office_id").primaryKey().references(() => offices.id, { onDelete: "cascade" }),
  vehicleType: varchar("vehicle_type", { length: 20 }).notNull().default("bike"),
  mileageKmPerLitre: decimal("mileage_km_per_litre", { precision: 8, scale: 2 }).notNull().default("40"),
  fuelPricePerLitre: decimal("fuel_price_per_litre", { precision: 8, scale: 2 }).notNull().default("105"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const pickupPartnerShifts = pgTable("pickup_partner_shifts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  partnerId: varchar("partner_id").notNull().references(() => pickupPartners.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  endedAt: timestamp("ended_at"),
  durationMinutes: integer("duration_minutes").notNull().default(0),
  distanceKm: decimal("distance_km", { precision: 12, scale: 3 }).notNull().default("0"),
  fuelLitres: decimal("fuel_litres", { precision: 12, scale: 3 }).notNull().default("0"),
  fuelCost: decimal("fuel_cost", { precision: 12, scale: 2 }).notNull().default("0"),
  mileageKmPerLitre: decimal("mileage_km_per_litre", { precision: 8, scale: 2 }),
  fuelPricePerLitre: decimal("fuel_price_per_litre", { precision: 8, scale: 2 }),
  startLat: decimal("start_lat", { precision: 10, scale: 7 }),
  startLng: decimal("start_lng", { precision: 10, scale: 7 }),
  endLat: decimal("end_lat", { precision: 10, scale: 7 }),
  endLng: decimal("end_lng", { precision: 10, scale: 7 }),
  lastLat: decimal("last_lat", { precision: 10, scale: 7 }),
  lastLng: decimal("last_lng", { precision: 10, scale: 7 }),
  lastFixAt: timestamp("last_fix_at"),
  pointCount: integer("point_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_pickup_partner_shifts_partner").on(table.partnerId, table.status),
  index("idx_pickup_partner_shifts_office").on(table.officeId, table.startedAt),
]);

export const pickupFuelClaims = pgTable("pickup_fuel_claims", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  partnerId: varchar("partner_id").notNull().references(() => pickupPartners.id, { onDelete: "cascade" }),
  shiftId: varchar("shift_id").notNull().references(() => pickupPartnerShifts.id, { onDelete: "cascade" }),
  distanceKm: decimal("distance_km", { precision: 12, scale: 3 }).notNull(),
  fuelLitres: decimal("fuel_litres", { precision: 12, scale: 3 }).notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  mileageKmPerLitre: decimal("mileage_km_per_litre", { precision: 8, scale: 2 }).notNull(),
  fuelPricePerLitre: decimal("fuel_price_per_litre", { precision: 8, scale: 2 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("requested"),
  notes: text("notes"),
  reviewNotes: text("review_notes"),
  requestedAt: timestamp("requested_at").defaultNow(),
  reviewedAt: timestamp("reviewed_at"),
  reviewedByUserId: varchar("reviewed_by_user_id"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_pickup_fuel_claims_shift").on(table.shiftId),
  index("idx_pickup_fuel_claims_office").on(table.officeId, table.status),
  index("idx_pickup_fuel_claims_partner").on(table.partnerId),
]);

export const pickupJobsRelations = relations(pickupJobs, ({ one }) => ({
  office: one(offices, {
    fields: [pickupJobs.officeId],
    references: [offices.id],
  }),
  branch: one(branches, {
    fields: [pickupJobs.branchId],
    references: [branches.id],
  }),
  bookingRequest: one(bookingRequests, {
    fields: [pickupJobs.bookingRequestId],
    references: [bookingRequests.id],
  }),
  partner: one(pickupPartners, {
    fields: [pickupJobs.partnerId],
    references: [pickupPartners.id],
  }),
  shipment: one(shipments, {
    fields: [pickupJobs.shipmentId],
    references: [shipments.id],
  }),
}));

// Insert schemas
export const insertOfficeSchema = createInsertSchema(offices).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBranchSchema = createInsertSchema(branches).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOfficeMemberSchema = createInsertSchema(officeMembers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBranchServiceAreaSchema = createInsertSchema(branchServiceAreas).omit({
  id: true,
  createdAt: true,
});

export const insertStoreRelocationRequestSchema = createInsertSchema(storeRelocationRequests).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  reviewedAt: true,
});

export const insertCustomerSchema = createInsertSchema(customers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCourierPartnerSchema = createInsertSchema(courierPartners).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTariffVersionSchema = createInsertSchema(tariffVersions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTariffRateRowSchema = createInsertSchema(tariffRateRows).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertShipmentSchema = createInsertSchema(shipments).omit({
  id: true,
  bookingNumber: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPaymentSchema = createInsertSchema(payments).omit({
  id: true,
  createdAt: true,
});

export const insertInvoiceSchema = createInsertSchema(invoices).omit({
  id: true,
  createdAt: true,
});

export const insertQuotationSchema = createInsertSchema(quotations).omit({
  id: true,
  quotationNumber: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBookingRequestSchema = createInsertSchema(bookingRequests).omit({
  id: true,
  requestNumber: true,
  createdAt: true,
  reviewedAt: true,
});

export const insertCustomerUserSchema = createInsertSchema(customerUsers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCustomerAddressSchema = createInsertSchema(customerAddresses).omit({
  id: true,
  createdAt: true,
});

export const insertCustomerSessionSchema = createInsertSchema(customerSessions).omit({
  id: true,
  createdAt: true,
});

export const insertCustomerPushTokenSchema = createInsertSchema(customerPushTokens).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCustomerNotificationSchema = createInsertSchema(customerNotifications).omit({
  id: true,
  createdAt: true,
});

export const insertBusinessProfileSchema = createInsertSchema(businessProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBusinessDestinationSchema = createInsertSchema(businessDestinations).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBusinessDailyJobSchema = createInsertSchema(businessDailyJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBusinessOrderSchema = createInsertSchema(businessOrders).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBusinessSettlementSchema = createInsertSchema(businessSettlements).omit({
  id: true,
  createdAt: true,
});

export const insertBookingJobSchema = createInsertSchema(bookingJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBookingEventSchema = createInsertSchema(bookingEvents).omit({
  id: true,
  createdAt: true,
});

export const insertPickupPartnerSchema = createInsertSchema(pickupPartners).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPickupPartnerSessionSchema = createInsertSchema(pickupPartnerSessions).omit({
  id: true,
  createdAt: true,
});

export const insertPickupJobSchema = createInsertSchema(pickupJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Types
export type Office = typeof offices.$inferSelect;
export type InsertOffice = z.infer<typeof insertOfficeSchema>;

export type Branch = typeof branches.$inferSelect;
export type InsertBranch = z.infer<typeof insertBranchSchema>;

export type OfficeMember = typeof officeMembers.$inferSelect;
export type InsertOfficeMember = z.infer<typeof insertOfficeMemberSchema>;

export type BranchServiceArea = typeof branchServiceAreas.$inferSelect;
export type InsertBranchServiceArea = z.infer<typeof insertBranchServiceAreaSchema>;

export type BranchWithServiceAreas = Branch & {
  serviceAreas: BranchServiceArea[];
};

export type StoreRelocationRequest = typeof storeRelocationRequests.$inferSelect;
export type InsertStoreRelocationRequest = z.infer<typeof insertStoreRelocationRequestSchema>;

export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;

export type CourierPartner = typeof courierPartners.$inferSelect;
export type InsertCourierPartner = z.infer<typeof insertCourierPartnerSchema>;

export type TariffVersion = typeof tariffVersions.$inferSelect;
export type InsertTariffVersion = z.infer<typeof insertTariffVersionSchema>;

export type TariffRateRow = typeof tariffRateRows.$inferSelect;
export type InsertTariffRateRow = z.infer<typeof insertTariffRateRowSchema>;

export type Shipment = typeof shipments.$inferSelect;
export type InsertShipment = z.infer<typeof insertShipmentSchema>;

export type Payment = typeof payments.$inferSelect;
export type InsertPayment = z.infer<typeof insertPaymentSchema>;

export type Invoice = typeof invoices.$inferSelect;
export type InsertInvoice = z.infer<typeof insertInvoiceSchema>;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type InvoiceBillTo = {
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  gstNumber?: string | null;
  customerType?: string | null;
};

export type Quotation = typeof quotations.$inferSelect;
export type InsertQuotation = z.infer<typeof insertQuotationSchema>;

export type BookingRequest = typeof bookingRequests.$inferSelect;
export type InsertBookingRequest = z.infer<typeof insertBookingRequestSchema>;

export type CustomerUser = typeof customerUsers.$inferSelect;
export type InsertCustomerUser = z.infer<typeof insertCustomerUserSchema>;

export type CustomerAddress = typeof customerAddresses.$inferSelect;
export type InsertCustomerAddress = z.infer<typeof insertCustomerAddressSchema>;

export type CustomerSession = typeof customerSessions.$inferSelect;
export type InsertCustomerSession = z.infer<typeof insertCustomerSessionSchema>;

export type CustomerPushToken = typeof customerPushTokens.$inferSelect;
export type InsertCustomerPushToken = z.infer<typeof insertCustomerPushTokenSchema>;

export type CustomerNotification = typeof customerNotifications.$inferSelect;
export type InsertCustomerNotification = z.infer<typeof insertCustomerNotificationSchema>;

export type BusinessProfile = typeof businessProfiles.$inferSelect;
export type InsertBusinessProfile = z.infer<typeof insertBusinessProfileSchema>;
export type BusinessDestination = typeof businessDestinations.$inferSelect;
export type InsertBusinessDestination = z.infer<typeof insertBusinessDestinationSchema>;
export type BusinessDailyJob = typeof businessDailyJobs.$inferSelect;
export type InsertBusinessDailyJob = z.infer<typeof insertBusinessDailyJobSchema>;
export type BusinessOrder = typeof businessOrders.$inferSelect;
export type InsertBusinessOrder = z.infer<typeof insertBusinessOrderSchema>;
export type BusinessSettlement = typeof businessSettlements.$inferSelect;
export type InsertBusinessSettlement = z.infer<typeof insertBusinessSettlementSchema>;

export type BookingJob = typeof bookingJobs.$inferSelect;
export type InsertBookingJob = z.infer<typeof insertBookingJobSchema>;
export type BookingEvent = typeof bookingEvents.$inferSelect;
export type InsertBookingEvent = z.infer<typeof insertBookingEventSchema>;

export const referralSettings = pgTable("referral_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id).unique(),
  commissionType: varchar("commission_type", { length: 20 }).notNull().default("percent"),
  commissionValue: decimal("commission_value", { precision: 10, scale: 2 }).notNull().default("10"),
  domesticCommissionType: varchar("domestic_commission_type", { length: 20 }).notNull().default("percent"),
  domesticCommissionValue: decimal("domestic_commission_value", { precision: 10, scale: 2 }).notNull().default("10"),
  internationalCommissionType: varchar("international_commission_type", { length: 20 }).notNull().default("flat"),
  internationalCommissionValue: decimal("international_commission_value", { precision: 10, scale: 2 }).notNull().default("300"),
  minPayoutAmount: decimal("min_payout_amount", { precision: 12, scale: 2 }).notNull().default("100"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const referralPartners = pgTable("referral_partners", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  customerUserId: varchar("customer_user_id").notNull().references(() => customerUsers.id).unique(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  bankAccountName: varchar("bank_account_name", { length: 120 }),
  bankAccountNumber: varchar("bank_account_number", { length: 20 }),
  bankIfsc: varchar("bank_ifsc", { length: 11 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_referral_partners_office").on(table.officeId),
  index("idx_referral_partners_code").on(table.code),
]);

export const referralPayouts = pgTable("referral_payouts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  partnerId: varchar("partner_id").notNull().references(() => referralPartners.id),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  note: text("note"),
  paidAt: timestamp("paid_at").defaultNow(),
  paidByUserId: varchar("paid_by_user_id"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_referral_payouts_office").on(table.officeId),
  index("idx_referral_payouts_partner").on(table.partnerId),
]);

export const referralCommissions = pgTable("referral_commissions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  officeId: varchar("office_id").notNull().references(() => offices.id),
  partnerId: varchar("partner_id").notNull().references(() => referralPartners.id),
  bookingRequestId: varchar("booking_request_id").notNull().references(() => bookingRequests.id).unique(),
  quotationId: varchar("quotation_id").references(() => quotations.id),
  quoteAmount: decimal("quote_amount", { precision: 12, scale: 2 }).notNull(),
  commissionType: varchar("commission_type", { length: 20 }).notNull(),
  commissionValue: decimal("commission_value", { precision: 10, scale: 2 }).notNull(),
  commissionAmount: decimal("commission_amount", { precision: 12, scale: 2 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  payoutId: varchar("payout_id").references(() => referralPayouts.id),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_referral_commissions_office").on(table.officeId),
  index("idx_referral_commissions_partner").on(table.partnerId),
  index("idx_referral_commissions_status").on(table.status),
]);

export const insertReferralSettingsSchema = createInsertSchema(referralSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertReferralPartnerSchema = createInsertSchema(referralPartners).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertReferralPayoutSchema = createInsertSchema(referralPayouts).omit({
  id: true,
  createdAt: true,
});
export const insertReferralCommissionSchema = createInsertSchema(referralCommissions).omit({
  id: true,
  createdAt: true,
});

export type ReferralSettings = typeof referralSettings.$inferSelect;
export type InsertReferralSettings = z.infer<typeof insertReferralSettingsSchema>;
export type ReferralPartner = typeof referralPartners.$inferSelect;
export type InsertReferralPartner = z.infer<typeof insertReferralPartnerSchema>;
export type ReferralPayout = typeof referralPayouts.$inferSelect;
export type InsertReferralPayout = z.infer<typeof insertReferralPayoutSchema>;
export type ReferralCommission = typeof referralCommissions.$inferSelect;
export type InsertReferralCommission = z.infer<typeof insertReferralCommissionSchema>;

export type PickupPartner = typeof pickupPartners.$inferSelect;
export type InsertPickupPartner = z.infer<typeof insertPickupPartnerSchema>;
export type PickupPartnerSession = typeof pickupPartnerSessions.$inferSelect;
export type InsertPickupPartnerSession = z.infer<typeof insertPickupPartnerSessionSchema>;
export type PickupPartnerPushToken = typeof pickupPartnerPushTokens.$inferSelect;
export type PickupJob = typeof pickupJobs.$inferSelect;
export type InsertPickupJob = z.infer<typeof insertPickupJobSchema>;
export type PickupFuelRate = typeof pickupFuelRates.$inferSelect;
export type PickupPartnerShift = typeof pickupPartnerShifts.$inferSelect;
export type PickupFuelClaim = typeof pickupFuelClaims.$inferSelect;

// Extended types for frontend use
export type ShipmentWithRelations = Shipment & {
  customer?: Customer | null;
  /** Shipper / From — who asked for courier service (shipments.bookedByCustomerId). */
  bookedByCustomer?: Customer | null;
  /** Consignee / To — who receives the parcel (shipments.receiverCustomerId). */
  receiverCustomer?: Customer | null;
  courierPartner?: CourierPartner | null;
  payments?: Payment[];
  invoice?: Invoice | null;
};

/**
 * One row per (shipment, recipient role) for the "shipment booked" WhatsApp message.
 * The row is claimed before sending, so partner syncs and retries never resend.
 */
export const shipmentWhatsappNotifications = pgTable("shipment_whatsapp_notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  shipmentId: varchar("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  /** sender | receiver */
  recipientRole: varchar("recipient_role", { length: 20 }).notNull(),
  /** E.164, e.g. +919876543210; null when the phone was missing or invalid. */
  phone: varchar("phone", { length: 20 }),
  /** pending | sent | dry_run | skipped | failed */
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  /** What created the shipment: hub, partner_import, pickup, resend, … */
  trigger: varchar("trigger", { length: 40 }),
  templateName: varchar("template_name", { length: 255 }),
  messageId: varchar("message_id", { length: 255 }),
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("uq_shipment_whatsapp_notifications_role").on(table.shipmentId, table.recipientRole),
]);

export type ShipmentWhatsappNotification = typeof shipmentWhatsappNotifications.$inferSelect;
