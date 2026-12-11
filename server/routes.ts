import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage, ensureHubBookingColumns, ensureBookingPackageColumns } from "./storage";
import { isAuthenticated, supabaseAdmin, generateStaffToken } from "./auth";
import { verifyGoogleToken } from "./google-verify";
import multer from "multer";
import path from "path";
import fs from "fs";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { db, verifyDatabaseConnection, databaseHost } from "./db";
import { isOpenAiConfigured, resolveOpenAiApiKey } from "./openai-config";
import { shipments, offices, bookingRequests, type BookingRequest, type ShipmentWithRelations } from "@shared/schema";
import { sql, eq, desc, and, inArray } from "drizzle-orm";
import { mergeHsnItems, searchHsnCatalog, type HsnCatalogItem } from "@shared/hsn-catalog";
import { searchWorldFirstItems } from "@shared/world-first-hsn";
import OpenAI from "openai";
import express from "express";
import {
  geocodeIndianPincode,
  isoCountryCode,
  isUsPostalCode,
  lookupIndianPincode,
  lookupInternationalPostal,
  resolvePostalCountry,
  searchIndianAddresses,
  searchInternationalAddresses,
  reverseGeocodeLatLng,
  getPlacesAutocomplete,
  getDirectionsRoute,
  getGoogleMapsApiKey,
  fetchGoogleStaticMap,
} from "./geocode";
import { parseInteractiveMapQuery, renderGoogleMapsInteractivePage } from "./maps-interactive";
import { parseRouteViewQuery, renderPickupRoutePage } from "./maps-route-view";
import { parseTariffSheetRows, parseTariffSheetBuffer, parsedRowsToInsert, parsedRowsToCsv, buildImportPreview, rowsToCsv, resolvePartnerId } from "./pricing";
import { parseTariffUploadBuffer } from "./tariff-image";
import { runRateCalculator, rateCalculatorRequestSchema } from "./rate-calculator";
import { calculateCustomerPrice } from "@shared/tariff-pricing";
import { TARIFF_CSV_TEMPLATE } from "@shared/pricing";
import { shipmentPackageSchema } from "@shared/document-template";
import {
  filledProducts,
  hubProductLineSchema,
  packageWeightSummary,
  parseNum,
} from "@shared/hub-booking";
import { bookingChannelFromSource, parseBookingChannel } from "@shared/booking-number";
import { mergePickupSettings, pickupSettingsSchema } from "@shared/pickup-settings";
import { appBannerSettingsSchema, publishedAppBanners } from "@shared/app-banners";
import { buildPartnerSyncPayload, PARTNER_SYNC_STATUSES } from "@shared/partner-sync";
import {
  ANALYTICS_IMPORT_SOURCES,
  ANALYTICS_SHIPMENT_TYPES,
  resolveAnalyticsDateRange,
  type AnalyticsImportSource,
  type AnalyticsShipmentType,
} from "@shared/analytics-date-range";
import { isDelhiveryB2bShipment, isDelhiveryPartner } from "@shared/delhivery";
import type { ShipmentAnalyticsFilters } from "./storage";
import { isWorldFirstPartner } from "@shared/world-first";
import { findWorldFirstMaster, WORLD_FIRST_DESTINATIONS } from "@shared/world-first-masters";
import {
  getDelhiveryConfigFromEnv,
  trackDelhiveryShipment,
  delhiveryConfigPublicStatus,
  getDelhiveryTat,
  updateDelhiveryEwayBill,
  cancelDelhiveryShipment,
  editDelhiveryShipment,
  checkDelhiveryPincode,
  fetchDelhiveryPackingSlipUrl,
} from "./integrations/delhivery";
import {
  listDelhiveryClientMappings,
  listDelhiveryPickupLocations,
  resolveDelhiveryHqClientId,
  trackDelhiveryB2bLrn,
} from "./integrations/delhivery-one-mcp";
import {
  cancelDelhiveryB2bShipment,
  delhiveryB2bConfigPublicStatus,
  fetchDelhiveryB2bLabelUrl,
  getDelhiveryB2bConfigFromEnv,
  trackDelhiveryB2bShipment,
} from "./integrations/delhivery-b2b";
import {
  ensureWorldFirstShipmentColumns,
  getWorldFirstConfigFromEnv,
  trackWorldFirstShipment,
  worldFirstConfigPublicStatus,
  checkWorldFirstDestination,
} from "./integrations/world-first";
import { erpCourierPublicStatus } from "./integrations/erp-courier-portal";
import {
  connectMetaLeadsPage,
  disconnectMetaLeads,
  getMetaLeadsSettingsView,
  handleMetaLeadsWebhookGet,
  handleMetaLeadsWebhookPost,
  syncMetaLeads,
  updateMetaLeadsPreferences,
} from "./integrations/meta-leads";
import { saveLeadSheetSettings, startLeadSheetPoller, syncLeadSheet } from "./integrations/lead-sheet";
import {
  confirmationText,
  confirmationWaLink,
  enquiryDetailsSchema,
  sendEnquiryConfirmation,
  updateEnquiryDetails,
} from "./enquiry-followup";
import {
  actorName,
  clearEnquiryFollowUp,
  completeEnquiryFollowUp,
  followUpDoneSchema,
  followUpInputSchema,
  listEnquiryFollowUps,
  setEnquiryFollowUp,
} from "./enquiry-follow-ups";
import { hubStaffProfiles } from "@shared/hub-staff";
import { pickupPartners as pickupPartnersTable } from "@shared/schema";
import {
  STAFF_TASK_TYPES,
  createTask,
  deleteTask,
  getTask,
  listTasksForEntity,
  updateTask,
  type StaffTaskType,
} from "./staff-work";
import {
  fetchWorldFirstAwbDocument,
  fetchWorldFirstAwbDocuments,
  formatWorldFirstDay,
  generateWorldFirstManifest,
  getWorldFirstCustomerRates,
  getWorldFirstWallet,
  listWorldFirstPendingAwbs,
  printWorldFirstManifest,
  probeWorldFirstAwbDocuments,
  searchWorldFirstManifests,
  WORLD_FIRST_AWB_DOCUMENTS,
  type WorldFirstAwbDocumentId,
} from "./integrations/world-first-portal";
import {
  BookingEngineError,
  getBookingSnapshot,
  resumeBooking,
  startBooking,
  cancelPartnerBooking,
  testPartnerConnection,
  validateBooking,
} from "./booking/service";
import { pullPartnerShipmentsIntoHub } from "./partner-import";
import { BOOKING_METHODS, defaultBookingMethodForPartner } from "@shared/booking-engine";
import {
  CUSTOMER_OTP_TEMPLATE_NAME,
  applyWelcomeTemplateDefaults,
  finalizeWhatsAppSettingsMediaUrls,
  resolveAppBaseUrl,
  buildWhatsAppTemplateComponents,
  describeTemplateParameterRequirements,
  enrichTemplateForSend,
  getTemplateDefinition,
  mergeWhatsAppSettings,
  normalizeWhatsAppPhone,
  resolveMessagingHeaderMediaUrl,
  resolveAccessTokenForSave,
  sanitizeWhatsAppSettingsForClient,
  templateParamsFilled,
  templateNeedsHeaderMedia,
  bookingWhatsAppExtras,
  buildWhatsAppDeliveryHints,
  buildWhatsAppDeliveryChecklist,
  buildWhatsAppDeliveryPreflight,
  describeWhatsAppDeliveryStatus,
  buildCustomTextDeliveryHints,
  resolveTemplateSendParams,
  resolveTemplateLanguageForSend,
  sanitizeWhatsAppMediaFields,
  whatsAppSettingsSchema,
} from "@shared/whatsapp";
import {
  buildCustomerTracking,
  buildCustomerTrackingSummary,
  mergeLiveCourierTracking,
  trackingFromCourierOnly,
} from "@shared/customer-tracking";
import { lookupConnectedCourierTracking } from "./public-courier-track";
import {
  configFromSettings,
  createWhatsAppAuthenticationOtpTemplate,
  fetchWhatsAppTemplates,
  formatMetaGraphError,
  resolveWhatsAppApiConfig,
  sendWhatsAppTemplateMessage,
  uploadWhatsAppMedia,
  localUploadedImagePath,
  sendWhatsAppTextMessage,
  testWhatsAppConnection,
} from "./integrations/whatsapp";
import {
  triggerBookingRequestWhatsApp,
} from "./integrations/whatsapp-notifications";
import { triggerCustomerNotification } from "./customer-notifications";
import { notifyAwbCreated, notifyShipmentStatusUpdated } from "./pickup-service";
import {
  getShipmentWhatsAppLog,
  getShipmentWhatsAppStatusMap,
  notifyShipmentCreatedWhatsApp,
  registerShipmentWhatsAppHooks,
} from "./shipment-whatsapp";
import { buildShipmentInvoicePdf, invoiceFileName } from "./shipment-invoice-pdf";
import { registerShipmentLinkRoutes } from "./shipment-links";
import { registerConsolidatedInvoiceRoutes } from "./consolidated-invoices";
import {
  getCustomerReferralDashboard,
  getOrCreateReferralSettings,
  getPublicReferralProgram,
  joinReferralProgram,
  listReferralPartners,
  listReferralPayouts,
  markReferralPayoutPaid,
  referralBankSchema,
  referralPartnerStatusSchema,
  referralPayoutCreateSchema,
  referralSettingsUpdateSchema,
  resolveReferralAttribution,
  updateReferralBank,
  updateReferralPartnerStatus,
  updateReferralSettings,
} from "./referral";
import {
  addBusinessTodayJob,
  cancelBusinessOrder,
  confirmBusinessToday,
  createBusinessDestination,
  createBusinessOrder,
  createPublicStoreOrder,
  deleteBusinessDestination,
  getBusinessProfileDto,
  getBusinessToday,
  getPublicStorefront,
  listBusinessAccounts,
  listCommandProAccountActivity,
  listCommandProBookings,
  listCommandProOrders,
  listBusinessBills,
  listBusinessDestinations,
  listBusinessOrders,
  queueBusinessOrderForPickup,
  settleBusinessBills,
  patchBusinessTodayJob,
  reviewBusinessAccount,
  submitBusinessApplication,
  updateBusinessDestination,
  updateBusinessProfile,
} from "./business-courier";
import {
  businessAddTodayJobSchema,
  businessApplicationSchema,
  businessOrderSchema,
  businessDailyJobPatchSchema,
  businessDestinationSchema,
  businessProfilePatchSchema,
  businessReviewSchema,
  businessSettleBillsSchema,
  businessStoreTypeSchema,
  isBusinessVerified,
  publicStoreOrderSchema,
  todayIsoDate,
} from "@shared/business-courier";
import {
  parseCoord,
  parseServiceRadiusKm,
} from "@shared/service-coverage";
import {
  evaluateCustomerCoverage,
  respondIfCustomerOutsideServiceArea,
  respondIfOutsideServiceArea,
} from "./service-coverage";
import {
  clearWelcomeCooldownForPhone,
  getRecentWhatsAppWebhookDebugEvents,
  getWhatsAppDeliveryStatus,
  verifyHeaderMediaReachable,
} from "./integrations/whatsapp-delivery";
import {
  handleWhatsAppWebhookGet,
  handleWhatsAppWebhookPost,
} from "./integrations/whatsapp-webhook";
import {
  consumeCustomerOtp,
  createOtpCustomerUser,
  issueCustomerSession,
  normalizeCustomerPhone,
  PLAY_REVIEW_CUSTOMER_OTP,
  PLAY_REVIEW_CUSTOMER_PHONE,
  sendCustomerOtp,
} from "./customer-otp";
import { loginOrRegisterCustomerWithGoogle } from "./customer-google";
import { assignPickupJob, ensurePickupTables } from "./pickup-dispatch";
import { registerPickupRoutes } from "./pickup-routes";
import { registerHubStaffRoutes } from "./hub-staff-routes";
import { registerKioskRoutes } from "./kiosk-routes";
import { registerLinkBookingRoutes, saveBookingIntake, withBookingIntake } from "./link-booking";
import {
  appendCameraDraftPhoto,
  createCameraDraft,
  getCameraDraft,
  verifyCameraDraftToken,
} from "./booking-camera-draft";

const SUPER_ADMIN_EMAIL = (
  process.env.XGOO_SUPER_ADMIN_EMAIL || "xgoo.express@gmail.com"
).toLowerCase();

// Validation schemas
const officeCreateSchema = z.object({
  name: z.string().min(1, "Office name is required"),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  gstNumber: z.string().optional(),
  publicSlug: z.string().optional(),
  documentSettings: z.record(z.unknown()).optional(),
  whatsappSettings: z.record(z.unknown()).optional(),
  pickupSettings: pickupSettingsSchema.optional(),
  appBannerSettings: appBannerSettingsSchema.optional(),
});

const officeUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  gstNumber: z.string().optional(),
  publicSlug: z.string().optional(),
  documentSettings: z.record(z.unknown()).optional(),
  whatsappSettings: z.record(z.unknown()).optional(),
  pickupSettings: pickupSettingsSchema.optional(),
  appBannerSettings: appBannerSettingsSchema.optional(),
});

const optionalCoordSchema = z.union([z.string(), z.number()]).optional().nullable();

const branchCreateSchema = z.object({
  name: z.string().min(1, "Branch name is required"),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  lat: optionalCoordSchema,
  lng: optionalCoordSchema,
  serviceRadiusKm: z.union([z.string(), z.number()]).optional(),
  isPrimary: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const branchUpdateSchema = branchCreateSchema.partial();

const serviceAreaCreateSchema = z.object({
  pincode: z.string().min(6, "Valid 6-digit pincode required").max(10),
  radiusKm: z.union([z.string(), z.number()]).optional(),
  label: z.string().optional(),
});

const serviceAreaUpdateSchema = serviceAreaCreateSchema.partial();

const customerCreateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(10, "Valid phone required"),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  gstNumber: z.string().optional(),
  customerType: z.enum(["walk_in", "business"]).default("walk_in"),
  paymentType: z.enum(["prepaid", "credit"]).default("prepaid"),
  serviceOpted: z.string().optional().or(z.literal("")),
  leadFrom: z.string().optional().or(z.literal("")),
  serviceRequestMethod: z.string().optional().or(z.literal("")),
  creditLimit: z.string().optional(),
});

const shipmentCustomerSchema = z
  .object({
    /** shipper = From (who asked for service); consignee = To (who receives). */
    role: z.enum(["shipper", "consignee"]).default("shipper"),
    customerId: z.string().min(1).nullable().optional(),
    customer: z
      .object({
        name: z.string().trim().min(1, "Name is required").max(255),
        phone: z.string().trim().min(10, "Valid phone required").max(20),
        customerType: z.enum(["walk_in", "business"]).default("walk_in"),
        gstNumber: z.string().max(20).optional(),
        email: z.string().email().optional().or(z.literal("")),
        address: z.string().max(1000).optional(),
        city: z.string().max(100).optional(),
        state: z.string().max(100).optional(),
        pincode: z.string().max(10).optional(),
      })
      .optional(),
  })
  .refine((v) => !(v.customerId && v.customer), { message: "Send customerId or customer, not both" });

function normalizePortalUrlInput(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

const portalUrlSchema = z
  .string()
  .optional()
  .or(z.literal(""))
  .transform((v) => normalizePortalUrlInput(v ?? ""))
  .refine((v) => v === "" || z.string().url().safeParse(v).success, {
    message: "Enter a valid URL (e.g. https://one.delhivery.com/)",
  });

const partnerCreateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  code: z.string().min(1).max(10),
  contactPerson: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  baseRateAir: z.string().optional(),
  baseRateSurface: z.string().optional(),
  ratePerKgAir: z.string().optional(),
  ratePerKgSurface: z.string().optional(),
  marginAmount: z.string().optional(),
  marginPercent: z.string().optional(),
  useTariffPricing: z.boolean().optional(),
  awbPrefix: z.string().optional(),
  awbRangeStart: z.string().optional(),
  awbRangeEnd: z.string().optional(),
  portalUrl: portalUrlSchema,
  bookingMethod: z.enum(BOOKING_METHODS).optional(),
  automationEnabled: z.boolean().optional(),
  isActive: z.boolean().default(true),
});

/** Empty / null optional ids from the booking form must not fail Zod. */
const optionalId = z.preprocess(
  (value) => (value === null || value === "" ? undefined : value),
  z.string().optional(),
);

const shipmentCreateSchema = z.object({
  customerId: optionalId,
  courierPartnerId: z.string().min(1, "Courier partner is required"),
  awbNumber: z.string().optional(),
  shipmentType: z.enum(["domestic", "international"]).default("domestic"),
  destinationCountry: z.string().optional().nullable(),
  pickupLocationName: z.string().optional().nullable(),
  channelOrderId: z.string().optional().nullable(),
  orderDate: z.string().optional().nullable(),
  senderName: z.string().min(1, "Sender name is required"),
  senderPhone: z.string().min(10, "Valid phone required"),
  senderEmail: z.string().optional().nullable(),
  senderAlternatePhone: z.string().optional().nullable(),
  senderAddress: z.string().min(1, "Address required"),
  senderAddressLine2: z.string().optional().nullable(),
  senderLandmark: z.string().optional().nullable(),
  senderCity: z.string().optional(),
  senderState: z.string().optional(),
  senderPincode: z.string().optional(),
  senderCountry: z.string().optional().nullable(),
  receiverName: z.string().min(1, "Receiver name is required"),
  receiverPhone: z.string().min(10, "Valid phone required"),
  receiverEmail: z.string().optional().nullable(),
  receiverAlternatePhone: z.string().optional().nullable(),
  receiverAddress: z.string().min(1, "Address required"),
  receiverAddressLine2: z.string().optional().nullable(),
  receiverLandmark: z.string().optional().nullable(),
  receiverCity: z.string().optional(),
  receiverState: z.string().optional(),
  receiverPincode: z.string().optional(),
  receiverCountry: z.string().optional().nullable(),
  weight: z.string().min(1, "Weight is required"),
  length: z.string().optional().nullable(),
  width: z.string().optional().nullable(),
  height: z.string().optional().nullable(),
  volumetricWeight: z.string().optional().nullable(),
  chargeableWeight: z.string().optional().nullable(),
  numberOfPieces: z.number().int().positive().default(1),
  contentDescription: z.string().optional(),
  declaredValue: z.string().optional().nullable(),
  packagePhotoUrls: z.array(z.string()).optional(),
  packages: z.array(shipmentPackageSchema).optional(),
  products: z.array(hubProductLineSchema).optional(),
  orderPaymentType: z.enum(["prepaid", "cod"]).default("prepaid"),
  collectableAmount: z.string().optional().nullable(),
  shippingCharges: z.string().optional().nullable(),
  giftwrapCharges: z.string().optional().nullable(),
  transactionCharges: z.string().optional().nullable(),
  resellerName: z.string().optional().nullable(),
  partnerProduct: z.string().optional().nullable(),
  partnerVendor: z.string().optional().nullable(),
  partnerService: z.string().optional().nullable(),
  originCode: z.string().optional().nullable(),
  destinationCode: z.string().optional().nullable(),
  senderContactName: z.string().optional().nullable(),
  receiverContactName: z.string().optional().nullable(),
  customsDocumentType: z.enum(["csb4", "csb5"]).optional().nullable(),
  incoTerms: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  invoiceDate: z.string().optional().nullable(),
  currency: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  iec: z.string().optional().nullable(),
  ioss: z.string().optional().nullable(),
  eori: z.string().optional().nullable(),
  shipmentPurpose: z.string().optional().nullable(),
  contentCategory: z.enum(["general", "document", "medicine"]).default("general"),
  serviceType: z.enum(["air", "surface"]),
  paymentMode: z.enum(["cash", "upi", "bank_transfer", "credit"]),
  baseAmount: z.string().optional(),
  gstAmount: z.string().optional(),
  totalAmount: z.string().min(1),
  bookingRequestId: z.string().uuid().optional(),
  xgooOrderId: z.string().max(32).optional().nullable(),
  bookingNumber: z.string().max(50).optional().nullable(),
  bookingChannel: z.enum(["PO", "GO", "SR"]).optional(),
  branchId: z.string().uuid().optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.shipmentType === "international" && !(data.destinationCountry || "").trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["destinationCountry"],
      message: "Destination country is required for international bookings",
    });
  }
  if (data.orderPaymentType === "cod" && !(data.collectableAmount || "").trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["collectableAmount"],
      message: "Collectable amount is required for COD",
    });
  }
});

function blankToNull(value?: string | null) {
  const trimmed = (value || "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

const statusUpdateSchema = z.object({
  status: z.enum(["booked", "picked_up", "in_transit", "delivered", "cancelled"]),
});

const partnerSyncUpdateSchema = z.object({
  partnerSyncStatus: z.enum(PARTNER_SYNC_STATUSES).optional(),
  externalAwb: z.string().optional().nullable(),
  awbNumber: z.string().optional().nullable(),
  partnerSyncError: z.string().optional().nullable(),
  copyExternalToAwb: z.boolean().optional(),
});

const dateParamSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD format");

function parseShipmentAnalyticsFilters(query: Record<string, unknown>): {
  from?: string;
  to?: string;
  partnerId?: string;
  shipmentType?: AnalyticsShipmentType;
  importSource?: AnalyticsImportSource;
} {
  const fromRaw = typeof query.from === "string" ? query.from : "";
  const toRaw = typeof query.to === "string" ? query.to : "";
  const fromOk = dateParamSchema.safeParse(fromRaw);
  const toOk = dateParamSchema.safeParse(toRaw);
  const partnerId =
    typeof query.partnerId === "string" && query.partnerId.trim() && query.partnerId !== "all"
      ? query.partnerId.trim()
      : undefined;
  const shipmentTypeRaw = typeof query.shipmentType === "string" ? query.shipmentType.trim() : "";
  const shipmentType = (ANALYTICS_SHIPMENT_TYPES as readonly string[]).includes(shipmentTypeRaw)
    ? (shipmentTypeRaw as AnalyticsShipmentType)
    : undefined;
  const importSourceRaw = typeof query.importSource === "string" ? query.importSource.trim() : "";
  const importSource = (ANALYTICS_IMPORT_SOURCES as readonly string[]).includes(importSourceRaw)
    ? (importSourceRaw as AnalyticsImportSource)
    : undefined;
  return {
    from: fromOk.success ? fromOk.data : undefined,
    to: toOk.success ? toOk.data : undefined,
    partnerId,
    shipmentType,
    importSource,
  };
}

function last10PhoneDigits(phone?: string | null) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function customerOwnsBookingRequest(
  request: { customerUserId?: string | null; officeId: string; senderPhone?: string | null },
  user: { id: string; officeId: string; phone?: string | null },
) {
  if (request.customerUserId === user.id) return true;
  if (request.customerUserId) return false;
  if (request.officeId !== user.officeId) return false;
  const requestPhone = last10PhoneDigits(request.senderPhone);
  const userPhone = last10PhoneDigits(user.phone);
  return requestPhone.length >= 10 && requestPhone === userPhone;
}

const reportTypeSchema = z.enum(["date_wise", "customer_wise", "partner_wise"]);

const quotationCreateSchema = z.object({
  customerName: z.string().min(1, "Customer name required"),
  customerPhone: z.string().optional(),
  customerEmail: z.string().email().optional().or(z.literal("")),
  senderCity: z.string().optional(),
  senderState: z.string().optional(),
  senderPincode: z.string().optional(),
  receiverCity: z.string().optional(),
  receiverState: z.string().optional(),
  receiverPincode: z.string().optional(),
  weight: z.string().min(1, "Weight required"),
  numberOfPieces: z.number().int().positive().default(1),
  contentDescription: z.string().optional(),
  declaredValue: z.string().optional().nullable(),
  serviceType: z.enum(["air", "surface"]),
  courierPartnerId: z.string().optional().nullable(),
  baseAmount: z.string().default("0"),
  additionalCharges: z.string().optional(),
  gstAmount: z.string().optional(),
  totalAmount: z.string().min(1),
  status: z.enum(["draft", "sent", "accepted", "rejected", "expired"]).default("draft"),
  validUntil: z.string().optional().nullable(),
  notes: z.string().optional(),
});

function uploadExtensionForContentType(contentType: string): string {
  const ct = contentType.toLowerCase();
  if (ct.includes("jpeg") || ct.includes("jpg")) return ".jpg";
  if (ct.includes("png")) return ".png";
  if (ct.includes("webp")) return ".webp";
  if (ct.includes("gif")) return ".gif";
  return "";
}

function normalizeBookingRequestBody(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  const b = { ...(body as Record<string, unknown>) };

  for (const key of ["senderPhone", "receiverPhone"]) {
    if (typeof b[key] === "string") {
      b[key] = (b[key] as string).replace(/\D/g, "");
    }
  }

  if (
    b.courierPreference === null ||
    b.courierPreference === undefined ||
    b.courierPreference === "" ||
    b.courierPreference === "none"
  ) {
    delete b.courierPreference;
  }

  if (b.senderEmail === null || b.senderEmail === undefined) {
    b.senderEmail = "";
  }

  if (b.declaredValue === null || b.declaredValue === undefined || b.declaredValue === "") {
    delete b.declaredValue;
  } else {
    b.declaredValue = String(b.declaredValue);
  }

  if (b.weight === null || b.weight === undefined) {
    b.weight = "";
  } else {
    b.weight = String(b.weight).trim();
  }

  if (b.contentDescription === null || b.contentDescription === undefined) {
    b.contentDescription = "";
  } else {
    b.contentDescription = String(b.contentDescription).trim();
  }

  for (const key of [
    "senderCity",
    "senderState",
    "senderPincode",
    "receiverCity",
    "receiverState",
    "receiverPincode",
    "destinationCountry",
    "notes",
    "pickupLocationName",
  ]) {
    if (b[key] === null || b[key] === "") {
      delete b[key];
    }
  }

  if (b.shipmentType !== "international") {
    b.shipmentType = "domestic";
  }

  if (typeof b.numberOfPieces === "string") {
    const parsed = parseInt(b.numberOfPieces, 10);
    b.numberOfPieces = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  } else if (b.numberOfPieces === null || b.numberOfPieces === undefined || b.numberOfPieces === "") {
    b.numberOfPieces = 1;
  }

  if (!b.receiverName || String(b.receiverName).trim() === "") {
    b.receiverName = "Recipient";
  }
  if (!b.receiverPhone || String(b.receiverPhone).replace(/\D/g, "").length < 10) {
    b.receiverPhone = b.senderPhone;
  }

  if (Array.isArray(b.packageItems)) {
    b.packageItems = (b.packageItems as unknown[])
      .map((item) => String(item || "").trim())
      .filter(Boolean)
      .slice(0, 20);
  } else {
    delete b.packageItems;
  }

  if (!b.contentDescription && Array.isArray(b.packageItems) && b.packageItems.length > 0) {
    b.contentDescription = (b.packageItems as string[]).join(", ");
  }

  for (const key of ["packageLength", "packageWidth", "packageHeight"]) {
    if (b[key] === null || b[key] === undefined || b[key] === "") {
      delete b[key];
    } else {
      b[key] = String(b[key]).trim();
    }
  }

  return b;
}

const bookingRequestCreateSchema = z.object({
  senderName: z.string().min(1, "Sender name required"),
  senderPhone: z.string().min(10, "Valid phone required").max(15),
  senderEmail: z.union([z.literal(""), z.string().email()]).optional(),
  senderAddress: z.string().min(1, "Address required"),
  senderAddressLine2: z.string().optional().nullable(),
  senderCity: z.string().optional(),
  senderState: z.string().optional(),
  senderPincode: z.string().optional(),
  receiverName: z.string().min(1, "Receiver name required"),
  receiverPhone: z.string().min(10, "Valid phone required").max(15),
  receiverAddress: z.string().min(1, "Address required"),
  receiverAddressLine2: z.string().optional().nullable(),
  receiverCity: z.string().optional(),
  receiverState: z.string().optional(),
  receiverPincode: z.string().optional(),
  weight: z
    .string()
    .trim()
    .min(1, "Weight is required")
    .refine((v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0;
    }, "Weight must be greater than 0"),
  numberOfPieces: z.number().int().positive("Number of pieces must be at least 1"),
  contentDescription: z.string().trim().min(1, "Package contents are required"),
  declaredValue: z.string().optional(),
  serviceType: z.enum(["air", "surface"]).default("surface"),
  courierPreference: z.string().optional(),
  shipmentType: z.enum(["domestic", "international"]).default("domestic"),
  destinationCountry: z.string().optional(),
  notes: z.string().optional(),
  packagePhotoUrls: z.array(z.string()).optional(),
  pickupLat: z.string().optional().nullable(),
  pickupLng: z.string().optional().nullable(),
  pickupLocationName: z.string().optional().nullable(),
  pickupDate: z.string().optional().nullable(),
  pickupTimeSlot: z.string().optional().nullable(),
  packageLength: z.string().optional(),
  packageWidth: z.string().optional(),
  packageHeight: z.string().optional(),
  packageItems: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
});

function parseBookingRequestBody(body: unknown) {
  return bookingRequestCreateSchema.parse(normalizeBookingRequestBody(body));
}

function trackingFromBookingRequest(
  request: {
    status: string;
    createdAt: Date | null;
    reviewedAt?: Date | null;
    pickupLocationName?: string | null;
    senderCity?: string | null;
    senderState?: string | null;
    senderAddress?: string | null;
    receiverCity?: string | null;
    receiverState?: string | null;
    receiverAddress?: string | null;
  },
  shipment?: {
    status: string;
    bookedAt?: Date | null;
    pickedUpAt?: Date | null;
    deliveredAt?: Date | null;
    senderCity?: string | null;
    senderState?: string | null;
    senderAddress?: string | null;
    receiverCity?: string | null;
    receiverState?: string | null;
    receiverAddress?: string | null;
    bookingNumber?: string | null;
    awbNumber?: string | null;
  } | null,
) {
  return buildCustomerTracking(
    {
      status: request.status,
      createdAt: request.createdAt ?? new Date(),
      reviewedAt: request.reviewedAt,
      pickupLocationName: request.pickupLocationName,
      senderCity: request.senderCity,
      senderState: request.senderState,
      senderAddress: request.senderAddress,
      receiverCity: request.receiverCity,
      receiverState: request.receiverState,
      receiverAddress: request.receiverAddress,
    },
    shipment
      ? {
          status: shipment.status,
          bookedAt: shipment.bookedAt,
          pickedUpAt: shipment.pickedUpAt,
          deliveredAt: shipment.deliveredAt,
          senderCity: shipment.senderCity,
          senderState: shipment.senderState,
          senderAddress: shipment.senderAddress,
          receiverCity: shipment.receiverCity,
          receiverState: shipment.receiverState,
          receiverAddress: shipment.receiverAddress,
          bookingNumber: shipment.bookingNumber,
          awbNumber: shipment.awbNumber,
        }
      : null,
  );
}

const HUB_CUSTOMER_BOOKING_SOURCES = new Set([
  "mobile_android",
  "mobile_ios",
  "mobile_app",
  "customer_portal",
  "b2b_daily",
  "in_store",
  "staff_portal",
  "hub_qr",
  "hub_counter_drop",
  "hub_kiosk",
  "website",
]);

/** Counter QR / kiosk drop-in at the store — do not create a doorstep pickup job. */
function isStoreCounterDropIn(body: unknown, source?: string | null): boolean {
  if (source === "hub_counter_drop") return true;
  if (!body || typeof body !== "object") return false;
  const mode = String((body as { collectionMode?: string }).collectionMode || "").trim();
  return mode === "store_drop" || mode === "drop_in" || mode === "in_store_drop";
}

type HubSearchHit = {
  kind: "shipment" | "request";
  id: string;
  label: string;
  detail: string;
  href: string;
};

function isHubCustomerBookingOrder(request: Pick<BookingRequest, "source" | "customerUserId">): boolean {
  if (request.source === "legacy") return Boolean(request.customerUserId);
  return HUB_CUSTOMER_BOOKING_SOURCES.has(request.source || "");
}

function hubRequestFunnelLabel(source?: string | null): string {
  switch (source) {
    case "b2b_daily":
      return "XGoo Pro";
    case "in_store":
    case "staff_portal":
    case "hub_qr":
    case "hub_counter_drop":
    case "hub_kiosk":
      return "In Store";
    case "website":
      return "Store link";
    default:
      return "XGoo Go";
  }
}

function hubSearchHrefForRequest(request: BookingRequest): string {
  if (request.convertedShipmentId) return `/shipments/${request.convertedShipmentId}`;
  const q = encodeURIComponent(request.requestNumber);
  return isHubCustomerBookingOrder(request) ? `/bookings?q=${q}` : `/enquiries?q=${q}`;
}

function buildHubSearchHits(
  foundShipments: ShipmentWithRelations[],
  foundRequests: BookingRequest[],
): HubSearchHit[] {
  const shipmentIds = new Set(foundShipments.map((row) => row.id));
  const hits: HubSearchHit[] = foundShipments.map((row) => ({
    kind: "shipment",
    id: row.id,
    label: row.bookingNumber,
    detail: [
      row.awbNumber ? `AWB ${row.awbNumber}` : row.externalAwb ? `AWB ${row.externalAwb}` : null,
      row.xgooOrderId && row.xgooOrderId !== row.bookingNumber ? row.xgooOrderId : null,
      row.senderName,
      row.receiverName,
    ]
      .filter(Boolean)
      .join(" · "),
    href: `/shipments/${row.id}`,
  }));

  for (const request of foundRequests) {
    if (request.convertedShipmentId && shipmentIds.has(request.convertedShipmentId)) continue;
    hits.push({
      kind: "request",
      id: request.id,
      label: request.requestNumber,
      detail: [
        hubRequestFunnelLabel(request.source),
        request.xgooOrderId && request.xgooOrderId !== request.requestNumber ? request.xgooOrderId : null,
        request.senderName,
        request.receiverName,
      ]
        .filter(Boolean)
        .join(" · "),
      href: hubSearchHrefForRequest(request),
    });
  }

  return hits.slice(0, 8);
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Setup Multer for local storage
  // When running on Vercel, the filesystem is read-only except for /tmp.
  const uploadDir = process.env.VERCEL
    ? path.join("/tmp", "uploads")
    : path.join(process.cwd(), "uploads");

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  void ensureHubBookingColumns().catch((error) => {
    console.error("Hub shipment columns could not be added:", error);
  });
  registerShipmentWhatsAppHooks();
  registerShipmentLinkRoutes(app);
  registerConsolidatedInvoiceRoutes(app, { isAuthenticated, resolveScope: resolveHubDataScope });
  void ensureWorldFirstShipmentColumns().catch((error) => {
    console.error("World First shipment columns could not be added:", error);
  });

  const fileStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, uniqueSuffix + path.extname(file.originalname));
    },
  });

  const upload = multer({
    storage: fileStorage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  });

  const tariffUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  });

  function isMultipartRequest(req: any): boolean {
    const ct = req.headers["content-type"] || "";
    return ct.includes("multipart/form-data");
  }

  function handleTariffUpload(req: any, res: Response, next: NextFunction) {
    tariffUpload.single("file")(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : "File upload failed";
        return res.status(400).json({ message });
      }
      next();
    });
  }

  function optionalTariffUpload(req: any, res: Response, next: NextFunction) {
    if (isMultipartRequest(req)) {
      return handleTariffUpload(req, res, next);
    }
    next();
  }

  const tariffJsonFileSchema = z.object({
    fileName: z.string().min(1),
    fileData: z.string().min(1),
    extraFiles: z
      .array(
        z.object({
          fileName: z.string().min(1),
          fileData: z.string().min(1),
        }),
      )
      .max(4)
      .optional(),
  });

  function readTariffFileBuffer(req: any): {
    buffer: Buffer;
    fileName: string;
    extraFiles?: Array<{ buffer: Buffer; fileName: string }>;
  } | null {
    if (req.file?.buffer) {
      return {
        buffer: req.file.buffer,
        fileName: req.file.originalname || "upload.csv",
      };
    }
    const jsonResult = tariffJsonFileSchema.safeParse(req.body);
    if (jsonResult.success) {
      try {
        const buffer = Buffer.from(jsonResult.data.fileData, "base64");
        if (buffer.length === 0) return null;
        const extraFiles = (jsonResult.data.extraFiles || [])
          .map((f) => ({
            buffer: Buffer.from(f.fileData, "base64"),
            fileName: f.fileName,
          }))
          .filter((f) => f.buffer.length > 0);
        return {
          buffer,
          fileName: jsonResult.data.fileName,
          extraFiles: extraFiles.length ? extraFiles : undefined,
        };
      } catch {
        return null;
      }
    }
    return null;
  }

  async function ensurePartnersForImport(
    officeId: string,
    parsed: ReturnType<typeof parseTariffSheetBuffer>,
    partners: Awaited<ReturnType<typeof storage.getPartnersByOffice>>,
  ) {
    const list = [...partners];
    const createdCodes: string[] = [];
    const codes = Array.from(new Set(parsed.map((p) => p.partnerCode).filter(Boolean)));
    const displayNames: Record<string, string> = {
      UPS: "UPS",
      FEDEX: "FedEx",
      DEL: "Delhivery",
      BD: "Blue Dart",
      DTDC: "DTDC",
      ICL: "Indian Couriers",
    };

    for (const code of codes) {
      if (resolvePartnerId(code, list)) continue;
      const upper = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20) || code.toUpperCase().slice(0, 20);
      const created = await storage.createPartner({
        officeId,
        name: displayNames[upper] || upper,
        code: upper,
        isActive: true,
        useTariffPricing: true,
      });
      list.push(created);
      createdCodes.push(upper);
    }
    return { partners: list, createdCodes };
  }

  function parseUploadedTariffFile(file: Express.Multer.File, defaultPartnerCode?: string) {
    if (file.buffer) {
      return parseTariffSheetBuffer(file.buffer, file.originalname, defaultPartnerCode);
    }
    if (file.path) {
      return parseTariffSheetRows(file.path, defaultPartnerCode);
    }
    throw new Error("Uploaded file has no readable content");
  }

  function persistUploadedFile(file: Express.Multer.File): string {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const filename = uniqueSuffix + path.extname(file.originalname || ".csv");
    const dest = path.join(uploadDir, filename);
    if (file.buffer) {
      fs.writeFileSync(dest, file.buffer);
    } else if (file.path) {
      fs.copyFileSync(file.path, dest);
    } else {
      throw new Error("Uploaded file has no readable content");
    }
    return filename;
  }

  async function isCustomerAuthenticated(req: any, res: Response, next: NextFunction) {
    const token = req.headers["x-customer-token"] as string;
    if (!token) {
      return res.status(401).json({ message: "Authentication required" });
    }
    const session = await storage.getCustomerSessionByToken(token);
    if (!session) {
      return res.status(401).json({ message: "Invalid or expired session" });
    }
    const customerUser = await storage.getCustomerUser(session.customerUserId);
    if (!customerUser) {
      return res.status(401).json({ message: "User not found" });
    }
    req.customerUser = customerUser;
    next();
  }

  async function isOfficeOrCustomerAuthenticated(req: any, res: Response, next: NextFunction) {
    const customerToken = req.headers["x-customer-token"] as string;
    if (customerToken) {
      return isCustomerAuthenticated(req, res, next);
    }
    return isAuthenticated(req, res, next);
  }

  // Staff & Admin Direct Authentication Routes
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }
      const normalizedEmail = email.trim().toLowerCase();
      let user = await storage.getUserByEmail(normalizedEmail);

      // Bootstrap super admin account on initial login if credentials match SUPER_ADMIN_EMAIL
      if (!user && normalizedEmail === SUPER_ADMIN_EMAIL) {
        const hash = await bcrypt.hash(password, 10);
        user = await storage.createUser({
          email: normalizedEmail,
          firstName: "Super",
          lastName: "Admin",
          passwordHash: hash,
        });
      }

      if (!user) {
        return res.status(401).json({ message: "Account not found. Please contact the administrator." });
      }

      if (!user.passwordHash) {
        return res.status(401).json({
          message: "No password set for this account. Please sign in with Google or reset your password.",
        });
      }

      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      const token = generateStaffToken({
        id: user.id,
        email: user.email || normalizedEmail,
        name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email?.split("@")[0],
      });

      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          user_metadata: {
            full_name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email?.split("@")[0],
          },
        },
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Internal error during login" });
    }
  });

  app.post("/api/auth/google", async (req, res) => {
    try {
      const token =
        req.body.token ||
        (req.headers.authorization?.startsWith("Bearer ")
          ? req.headers.authorization.slice("Bearer ".length).trim()
          : null);
      if (!token) {
        return res.status(400).json({ message: "Google authentication token is required" });
      }

      const googleUser = await verifyGoogleToken(token);
      if (!googleUser.email) {
        return res.status(400).json({ message: "Google account does not provide an email address" });
      }

      const normalizedEmail = googleUser.email.trim().toLowerCase();
      let user =
        (await storage.getUserByGoogleId(googleUser.id)) ||
        (await storage.getUserByEmail(normalizedEmail));

      if (!user) {
        user = await storage.createUser({
          email: normalizedEmail,
          googleId: googleUser.id,
          firstName: googleUser.name,
          profileImageUrl: googleUser.picture,
        });
      } else if (!user.googleId) {
        user = (await storage.updateUser(user.id, { googleId: googleUser.id })) || user;
      }

      const sessionToken = generateStaffToken({
        id: user.id,
        email: user.email || normalizedEmail,
        name: googleUser.name,
      });

      res.json({
        token: sessionToken,
        user: {
          id: user.id,
          email: user.email,
          user_metadata: {
            full_name: [user.firstName, user.lastName].filter(Boolean).join(" ") || googleUser.name,
          },
        },
      });
    } catch (error) {
      console.error("Google staff auth error:", error);
      const raw = error instanceof Error ? error.message : "";
      const databaseDown =
        /ENOTFOUND|ENOIDENTIFIER|tenant\/user|ECONNREFUSED|connection terminated|timeout/i.test(raw);
      res.status(databaseDown ? 503 : 401).json({
        message: databaseDown
          ? "Could not reach the XGoo database. Try email sign-in, or wait a moment and try Google again."
          : raw || "Failed to authenticate with Google",
      });
    }
  });

  app.get("/api/auth/me", isAuthenticated, async (req: any, res) => {
    res.json({
      user: req.user,
      staffMember: req.staffMember,
      role: req.staffRole,
    });
  });

  app.post("/api/auth/logout", async (_req, res) => {
    res.json({ success: true });
  });

  // Local Storage Routes
  app.post("/api/uploads/request-url", isOfficeOrCustomerAuthenticated, (req, res) => {
    const id = randomUUID();
    res.json({
      uploadURL: `/api/uploads/direct/${id}`,
      objectPath: `/objects/${id}`,
    });
  });

  app.put(
    "/api/uploads/direct/:id",
    isOfficeOrCustomerAuthenticated,
    express.raw({ type: () => true, limit: "10mb" }),
    async (req, res) => {
      try {
        const { id } = req.params;
        if (!/^[0-9a-f-]{36}$/i.test(id)) {
          return res.status(400).json({ error: "Invalid upload id" });
        }
        const data = req.body;
        if (!Buffer.isBuffer(data) || data.length === 0) {
          return res.status(400).json({ error: "No file uploaded" });
        }
        const contentType = (req.headers["content-type"] as string) || "application/octet-stream";
        const ext = uploadExtensionForContentType(contentType);
        const filename = `${id}${ext}`;
        const filePath = path.join(uploadDir, filename);
        await fs.promises.writeFile(filePath, data);
        const objectPath = `/objects/${filename}`;
        res.json({ publicUrl: objectPath, objectPath });
      } catch (error) {
        console.error("Error saving upload:", error);
        res.status(500).json({ error: "Failed to save upload" });
      }
    },
  );

  app.post("/api/booking-camera-drafts", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const draft = await createCameraDraft(officeId, req.user.id);
      res.json(draft);
    } catch (error) {
      console.error("Error creating booking camera draft:", error);
      res.status(500).json({ message: "Could not start the package camera session." });
    }
  });

  app.get("/api/public/booking-camera/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!verifyCameraDraftToken(token, id)) {
        return res.status(401).json({ message: "This camera link is invalid or expired." });
      }
      const draft = await getCameraDraft(id);
      if (!draft) {
        return res.status(410).json({ message: "This camera session has expired. Open New Booking again." });
      }
      res.json({ id: draft.id, photos: draft.photos });
    } catch (error) {
      console.error("Error reading booking camera draft:", error);
      res.status(500).json({ message: "Could not load package photos." });
    }
  });

  app.post("/api/public/booking-camera/:id/photos", async (req, res) => {
    try {
      const { id } = req.params;
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!verifyCameraDraftToken(token, id)) {
        return res.status(401).json({ message: "This camera link is invalid or expired." });
      }
      const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64 : "";
      const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(imageBase64);
      if (!match) {
        return res.status(400).json({ message: "A JPEG or PNG photo is required." });
      }
      const contentType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], "base64");
      if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
        return res.status(400).json({ message: "Photo must be under 10 MB." });
      }
      const fileId = randomUUID();
      const ext = uploadExtensionForContentType(contentType) || ".jpg";
      const filename = `${fileId}${ext}`;
      const filePath = path.join(uploadDir, filename);
      await fs.promises.writeFile(filePath, buffer);
      const objectPath = `/objects/${filename}`;
      const photos = await appendCameraDraftPhoto(id, objectPath);
      res.json({ photos, objectPath });
    } catch (error) {
      const status =
        typeof (error as { status?: number })?.status === "number"
          ? (error as { status: number }).status
          : 500;
      if (status >= 500) console.error("Error saving booking camera photo:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Could not save the package photo.",
      });
    }
  });

  storage.backfillPublicSlugs().catch((err) =>
    console.error("Failed to backfill public slugs:", err)
  );
  storage.backfillBranches().catch((err) =>
    console.error("Failed to backfill branches:", err)
  );

  async function getOrCreateOffice(userId: string, officeName?: string): Promise<string> {
    const office = await storage.getOfficeByUserId(userId);
    if (!office) {
      throw new Error(
        `No XGoo organization is assigned to this staff account${officeName ? ` (${officeName})` : ""}`,
      );
    }
    return office.id;
  }

  // Helper to verify resource belongs to user's office
  async function verifyOwnership(userId: string, resourceOfficeId: string): Promise<boolean> {
    const office = await storage.getOfficeByUserId(userId);
    return office?.id === resourceOfficeId;
  }

  async function resolveBranchIdForBooking(
    officeId: string,
    data: {
      senderPincode?: string | null;
      pickupLat?: string | number | null;
      pickupLng?: string | number | null;
    },
  ): Promise<string | undefined> {
    const branch = await storage.findBranchForPickup(officeId, {
      pincode: data.senderPincode,
      lat: data.pickupLat != null && data.pickupLat !== "" ? parseFloat(String(data.pickupLat)) : null,
      lng: data.pickupLng != null && data.pickupLng !== "" ? parseFloat(String(data.pickupLng)) : null,
    });
    return branch?.id;
  }

  function readRequestedHubBranchId(body: unknown): string | undefined {
    if (!body || typeof body !== "object") return undefined;
    const rec = body as Record<string, unknown>;
    const raw = rec.hubBranchId ?? rec.hub;
    if (typeof raw !== "string") return undefined;
    const id = raw.trim();
    if (!id || id.length > 80) return undefined;
    return id;
  }

  async function resolveLockedHubForOffice(
    officeId: string,
    requestedId: string | undefined,
  ): Promise<{ id: string; name: string } | null> {
    if (!requestedId) return null;
    const branch = await storage.getBranch(requestedId);
    if (!branch || branch.officeId !== officeId || branch.isActive === false) {
      const error = new Error("This Hub counter is not available for booking.");
      (error as Error & { status: number }).status = 400;
      throw error;
    }
    return { id: branch.id, name: branch.name };
  }

  function httpStatusFromError(error: unknown, fallback = 500): number {
    const status = (error as { status?: number })?.status;
    return typeof status === "number" && status >= 400 && status < 600 ? status : fallback;
  }

  const staffMemberInputSchema = z.object({
    email: z.string().email(),
    displayName: z.string().trim().min(1).max(255),
    role: z.enum(["staff", "branch_manager"]).default("staff"),
    branchId: z.string().uuid().nullable().optional(),
    password: z.string().trim().min(6).max(72).optional().or(z.literal("")),
  });

  const staffMemberUpdateSchema = z.object({
    displayName: z.string().trim().min(1).max(255).optional(),
    role: z.enum(["staff", "branch_manager"]).optional(),
    status: z.enum(["active", "inactive"]).optional(),
    branchId: z.string().uuid().nullable().optional(),
  });

  function isSuperAdmin(req: any): boolean {
    return req.staffRole === "super_admin";
  }

  type HubDataScope = { officeId: string; branchId?: string | null };

  async function resolveHubDataScope(req: any): Promise<HubDataScope> {
    const officeId = await getOrCreateOffice(req.user.id);
    if (isSuperAdmin(req)) return { officeId };
    const assigned = (req.staffMember as { branchId?: string | null } | undefined)?.branchId;
    return { officeId, branchId: assigned || null };
  }

  function hubCanAccessStoreRecord(scope: HubDataScope, recordBranchId?: string | null) {
    if (scope.branchId === undefined) return true;
    if (!scope.branchId) return false;
    return recordBranchId === scope.branchId;
  }

  function superAdminOnly(req: any, res: Response, next: NextFunction) {
    if (!isSuperAdmin(req)) {
      return res.status(403).json({ message: "Super Admin access is required" });
    }
    next();
  }

  function hubStaffCanEditBranch(req: any, branch: { id: string; isPrimary?: boolean | null }): boolean {
    if (isSuperAdmin(req)) return true;
    const member = req.staffMember as { branchId?: string | null; status?: string } | undefined;
    if (!member || member.status !== "active" || !member.branchId) return false;
    return member.branchId === branch.id;
  }

  async function normalizeBranchLocation<T extends {
    lat?: string | number | null;
    lng?: string | number | null;
    pincode?: string | null;
    serviceRadiusKm?: string | number;
  }>(data: T): Promise<T & { lat?: string | null; lng?: string | null; serviceRadiusKm?: string }> {
    const lat = parseCoord(data.lat);
    const lng = parseCoord(data.lng);
    let nextLat = lat == null ? (data.lat === null ? null : undefined) : String(lat);
    let nextLng = lng == null ? (data.lng === null ? null : undefined) : String(lng);
    if ((nextLat == null || nextLng == null) && data.pincode) {
      const coords = await geocodeIndianPincode(data.pincode);
      if (coords) {
        nextLat = String(coords.lat);
        nextLng = String(coords.lng);
      }
    }
    return {
      ...data,
      lat: nextLat,
      lng: nextLng,
      serviceRadiusKm:
        data.serviceRadiusKm == null ? undefined : String(parseServiceRadiusKm(data.serviceRadiusKm)),
    };
  }

  async function requireSuperAdmin(req: any, res: Response) {
    if (!isSuperAdmin(req)) {
      res.status(403).json({ message: "XGoo Command Super Admin access is required" });
      return null;
    }
    const office = await storage.getOfficeByUserId(req.user.id);
    if (!office) {
      res.status(404).json({ message: "XGoo organization was not found" });
      return null;
    }
    return office;
  }

  async function requireStaffDirectoryAccess(req: any, res: Response) {
    const office = await storage.getOfficeByUserId(req.user.id);
    if (!office) {
      res.status(404).json({ message: "XGoo organization was not found" });
      return null;
    }
    if (isSuperAdmin(req)) {
      return { office, isSuperAdmin: true as const, branchId: null as string | null };
    }
    const member = req.staffMember as { role?: string; branchId?: string | null } | undefined;
    if (member?.role === "branch_manager" && member.branchId) {
      return { office, isSuperAdmin: false as const, branchId: member.branchId };
    }
    res.status(403).json({
      message: "Only XGoo Command Super Admin or an XGoo Hub store manager can manage staff.",
    });
    return null;
  }

  // Office routes
  app.get("/api/office", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (office) {
        try {
          await storage.ensureDefaultBranchForOffice(office);
        } catch (branchErr) {
          console.error("Error ensuring default branch:", branchErr);
        }
      }
      res.json(office || null);
    } catch (error) {
      console.error("Error fetching office:", error);
      res.status(500).json({ message: "Failed to fetch office" });
    }
  });

  app.post("/api/office", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const existing = await storage.getOfficeByUserId(userId);
      if (existing) {
        return res.status(400).json({ message: "Office already exists" });
      }
      const validated = officeCreateSchema.parse(req.body);
      const office = await storage.createOffice({ ...validated, userId });
      res.json(office);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating office:", error);
      res.status(500).json({ message: "Failed to create office" });
    }
  });

  app.patch("/api/office/:id", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      // Verify ownership
      const userOffice = await storage.getOfficeByUserId(userId);
      if (!userOffice || userOffice.id !== id) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = officeUpdateSchema.parse(req.body);
      const office = await storage.updateOffice(id, validated);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      res.json(office);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating office:", error);
      res.status(500).json({ message: "Failed to update office" });
    }
  });

  app.get("/api/staff/me", isAuthenticated, async (req: any, res) => {
    const office = await storage.getOfficeByUserId(req.user.id);
    if (!office) return res.status(404).json({ message: "Organization not found" });
    const member = await storage.getOfficeMemberByUserId(req.user.id);
    res.json({
      officeId: office.id,
      role: isSuperAdmin(req) ? "super_admin" : member?.role || "staff",
      branchId: member?.branchId || null,
      isSuperAdmin: isSuperAdmin(req),
    });
  });

  app.get("/api/command/stores", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json({ stores: await storage.getStoreRevenueSummaries(office.id) });
    } catch (error) {
      console.error("Error fetching Command store summaries:", error);
      res.status(500).json({ message: "Failed to load store revenue" });
    }
  });

  app.get("/api/command/relocation", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const status = typeof req.query.status === "string" ? req.query.status : "pending";
      res.json({ requests: await storage.listRelocationRequests(office.id, status) });
    } catch (error) {
      console.error("Error listing relocation requests:", error);
      res.status(500).json({ message: "Failed to load relocation requests" });
    }
  });

  app.patch("/api/command/relocation/:id", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const existing = await storage.getRelocationRequest(req.params.id);
      if (!existing || existing.officeId !== office.id) {
        return res.status(404).json({ message: "Relocation request not found" });
      }
      if (existing.status !== "pending") {
        return res.status(400).json({ message: "This request has already been reviewed." });
      }
      const status = req.body?.status === "rejected" ? "rejected" : "approved";
      const updated = await storage.updateRelocationRequest(existing.id, {
        status,
        reviewedByUserId: req.user.id,
        reviewedAt: new Date(),
      });
      res.json(updated);
    } catch (error) {
      console.error("Error reviewing relocation:", error);
      res.status(500).json({ message: "Failed to review relocation" });
    }
  });

  async function handleRateCalculator(req: any, res: Response) {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const data = rateCalculatorRequestSchema.parse(req.body);
      const result = await runRateCalculator(officeId, data);
      res.json(result);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number }).status === "number"
        ? (error as { status: number }).status
        : 500;
      const message = error instanceof Error ? error.message : "Failed to calculate rates";
      if (status >= 500) {
        console.error("Rate calculator error:", error);
      }
      res.status(status).json({ message });
    }
  }

  app.post("/api/booking/rate-calculator", isAuthenticated, handleRateCalculator);
  app.post("/api/command/rate-calculator", isAuthenticated, handleRateCalculator);

  app.get("/api/command/pro-accounts", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const accounts = await listBusinessAccounts(office.id);
      const accountIds = accounts.map((account) => account.id);
      const [bookings, orders] = await Promise.all([
        listCommandProBookings(office.id, accountIds),
        listCommandProOrders(office.id, accountIds),
      ]);
      res.json({ accounts, bookings, orders });
    } catch (error) {
      console.error("Error fetching Pro accounts:", error);
      res.status(500).json({ message: "Failed to load Pro accounts" });
    }
  });

  app.get("/api/command/pro-accounts/:id/activity", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await listCommandProAccountActivity(office.id, req.params.id));
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      console.error("Error fetching Pro account activity:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to load Pro bookings",
      });
    }
  });

  app.patch("/api/command/pro-accounts/:id", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = businessReviewSchema.parse(req.body || {});
      res.json(
        await reviewBusinessAccount(office.id, req.params.id, {
          status: body.status,
          note: body.note,
          reviewerUserId: req.user.id,
        }),
      );
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      console.error("Error reviewing Pro account:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to review Pro account",
      });
    }
  });

  app.get("/api/command/referral/settings", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await getOrCreateReferralSettings(office.id));
    } catch (error) {
      console.error("Error loading referral settings:", error);
      res.status(500).json({ message: "Failed to load referral settings" });
    }
  });

  app.put("/api/command/referral/settings", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = referralSettingsUpdateSchema.parse(req.body || {});
      res.json(await updateReferralSettings(office.id, body));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating referral settings:", error);
      res.status(500).json({ message: "Failed to update referral settings" });
    }
  });

  app.get("/api/command/referral/partners", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await listReferralPartners(office.id));
    } catch (error) {
      console.error("Error listing referral partners:", error);
      res.status(500).json({ message: "Failed to load referral partners" });
    }
  });

  app.patch("/api/command/referral/partners/:id", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = referralPartnerStatusSchema.parse(req.body || {});
      res.json(await updateReferralPartnerStatus(office.id, req.params.id, body.status));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to update referral partner",
      });
    }
  });

  app.get("/api/command/referral/payouts", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await listReferralPayouts(office.id));
    } catch (error) {
      console.error("Error listing referral payouts:", error);
      res.status(500).json({ message: "Failed to load referral payouts" });
    }
  });

  app.post("/api/command/referral/payouts", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = referralPayoutCreateSchema.parse(req.body || {});
      res.json(
        await markReferralPayoutPaid({
          officeId: office.id,
          partnerId: body.partnerId,
          paidByUserId: req.user.id,
          note: body.note,
        }),
      );
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to mark referral payout",
      });
    }
  });

  app.get("/api/staff-members", isAuthenticated, async (req: any, res) => {
    try {
      const context = await requireStaffDirectoryAccess(req, res);
      if (!context) return;
      if (context.isSuperAdmin) {
        await storage.upsertOfficeMember({
          officeId: context.office.id,
          userId: req.user.id,
          email: SUPER_ADMIN_EMAIL,
          displayName:
            [req.user.user_metadata?.firstName, req.user.user_metadata?.lastName]
              .filter(Boolean)
              .join(" ") || "XGoo Command Super Admin",
          role: "super_admin",
          status: "active",
          branchId: null,
          invitedByUserId: req.user.id,
        });
      }
      const members = await storage.getOfficeMembersByOffice(context.office.id);
      res.json(
        context.isSuperAdmin
          ? members
          : members.filter((member) => member.branchId === context.branchId && member.role !== "super_admin"),
      );
    } catch (error) {
      console.error("Error fetching staff members:", error);
      res.status(500).json({ message: "Failed to fetch staff members" });
    }
  });

  app.post("/api/staff-members", isAuthenticated, async (req: any, res) => {
    try {
      const context = await requireStaffDirectoryAccess(req, res);
      if (!context) return;
      const office = context.office;
      const validated = staffMemberInputSchema.parse(req.body);
      if (validated.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL) {
        return res.status(400).json({ message: "The Super Admin is already a member" });
      }
      if (!context.isSuperAdmin) {
        validated.role = "staff";
        validated.branchId = context.branchId;
      }
      if (context.isSuperAdmin && !validated.branchId) {
        return res.status(400).json({ message: "Assign this Hub account to a store" });
      }
      if (validated.branchId) {
        const branch = await storage.getBranch(validated.branchId);
        if (!branch || branch.officeId !== office.id) {
          return res.status(400).json({ message: "Invalid store assignment" });
        }
      }

      const normalizedEmail = validated.email.trim().toLowerCase();
      const password = validated.password?.trim() || "";
      const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;
      let authUser = await storage.getUserByEmail(normalizedEmail);
      if (authUser && !context.isSuperAdmin) {
        // A store manager may only re-add people from their own store; never move
        // (or reset the password of) another store's login or another organisation's.
        const existingMember = await storage.getOfficeMemberByUserId(authUser.id);
        const ownStore =
          existingMember?.officeId === office.id &&
          existingMember.branchId === context.branchId &&
          existingMember.role === "staff";
        const unattached = !existingMember && !(await storage.getOfficeByUserId(authUser.id));
        if (!ownStore && !unattached) {
          return res.status(409).json({
            message: "This email already has an XGoo login. Ask XGoo Command to move it to your store.",
          });
        }
      }
      let invitationSent = false;
      if (!authUser) {
        authUser = await storage.createUser({
          email: normalizedEmail,
          firstName: validated.displayName,
          ...(passwordHash ? { passwordHash } : {}),
        });
        invitationSent = true;
      } else if (passwordHash) {
        authUser = (await storage.updateUser(authUser.id, { passwordHash })) || authUser;
      }
      if (!authUser) {
        return res.status(500).json({ message: "Failed to create staff identity" });
      }

      const member = await storage.upsertOfficeMember({
        officeId: office.id,
        userId: authUser.id,
        email: normalizedEmail,
        displayName: validated.displayName,
        role: validated.role,
        status: "active",
        branchId: validated.branchId || null,
        invitedByUserId: req.user.id,
      });
      res.status(201).json({ member, invitationSent });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const message = error instanceof Error ? error.message : "Failed to add staff member";
      console.error("Error adding staff member:", error);
      res.status(500).json({ message });
    }
  });

  app.patch("/api/staff-members/:id", isAuthenticated, async (req: any, res) => {
    try {
      const context = await requireStaffDirectoryAccess(req, res);
      if (!context) return;
      const office = context.office;
      const existing = (await storage.getOfficeMembersByOffice(office.id)).find(
        (member) => member.id === req.params.id,
      );
      if (!existing) return res.status(404).json({ message: "Staff member not found" });
      if (existing.userId === office.userId || existing.role === "super_admin") {
        return res.status(400).json({ message: "The Super Admin cannot be modified" });
      }
      if (!context.isSuperAdmin && existing.branchId !== context.branchId) {
        return res.status(403).json({ message: "You can only manage staff for your XGoo Hub store." });
      }
      const validated = staffMemberUpdateSchema.parse(req.body);
      if (!context.isSuperAdmin) {
        validated.role = "staff";
        validated.branchId = context.branchId;
      }
      if (context.isSuperAdmin && validated.branchId === null) {
        return res.status(400).json({ message: "Assign this Hub account to a store" });
      }
      if (validated.branchId) {
        const branch = await storage.getBranch(validated.branchId);
        if (!branch || branch.officeId !== office.id) {
          return res.status(400).json({ message: "Invalid store assignment" });
        }
      }
      const updated = await storage.updateOfficeMember(
        existing.id,
        office.id,
        validated,
      );
      res.json(updated);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating staff member:", error);
      res.status(500).json({ message: "Failed to update staff member" });
    }
  });

  app.delete("/api/staff-members/:id", isAuthenticated, async (req: any, res) => {
    try {
      const context = await requireStaffDirectoryAccess(req, res);
      if (!context) return;
      const office = context.office;
      const existing = (await storage.getOfficeMembersByOffice(office.id)).find(
        (member) => member.id === req.params.id,
      );
      if (!existing) return res.status(404).json({ message: "Staff member not found" });
      if (existing.userId === office.userId || existing.role === "super_admin") {
        return res.status(400).json({ message: "The Super Admin cannot be removed" });
      }
      if (!context.isSuperAdmin && existing.branchId !== context.branchId) {
        return res.status(403).json({ message: "You can only remove staff from your XGoo Hub store." });
      }
      await storage.deleteOfficeMember(existing.id, office.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing staff member:", error);
      res.status(500).json({ message: "Failed to remove staff member" });
    }
  });

  // Meta Lead Ads → enquiries (XGoo Command)
  app.get("/api/meta/leads/webhook", (req, res) => {
    void handleMetaLeadsWebhookGet(req, res);
  });

  app.post("/api/meta/leads/webhook", (req, res) => {
    void handleMetaLeadsWebhookPost(req, res);
  });

  app.get("/api/meta/leads/settings", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await getMetaLeadsSettingsView(office.id));
    } catch (error) {
      console.error("Meta leads settings error:", error);
      res.status(500).json({ message: "Failed to load Meta lead settings" });
    }
  });

  app.post("/api/meta/leads/connect", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = z.object({
        pageId: z.string().trim().max(64).optional(),
        pageAccessToken: z.string().trim().max(1000).optional(),
        defaultBranchId: z.string().trim().max(80).nullable().optional(),
      }).parse(req.body || {});
      res.json(await connectMetaLeadsPage(office.id, body));
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not connect the Page" });
    }
  });

  app.patch("/api/meta/leads/settings", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = z.object({
        enabled: z.boolean().optional(),
        defaultBranchId: z.string().trim().max(80).nullable().optional(),
        regenerateVerifyToken: z.boolean().optional(),
      }).parse(req.body || {});
      if (body.defaultBranchId) {
        const branch = await storage.getBranch(body.defaultBranchId);
        if (!branch || branch.officeId !== office.id) {
          return res.status(400).json({ message: "Pick one of your XGoo Hubs" });
        }
      }
      res.json(await updateMetaLeadsPreferences(office.id, body));
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not save" });
    }
  });

  app.post("/api/meta/leads/disconnect", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await disconnectMetaLeads(office.id));
    } catch (error) {
      res.status(500).json({ message: (error as Error).message || "Could not disconnect" });
    }
  });

  startLeadSheetPoller();
  void ensureBookingPackageColumns().catch((error) => console.error("booking_requests columns:", error));

  app.patch("/api/meta/leads/sheet", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = z.object({
        sheetUrl: z.string().trim().max(500).nullable().optional(),
        sheetEnabled: z.boolean().optional(),
      }).parse(req.body || {});
      await saveLeadSheetSettings(office.id, body);
      let sync: Awaited<ReturnType<typeof syncLeadSheet>> | null = null;
      let syncError: string | null = null;
      if (body.sheetEnabled !== false && body.sheetUrl) {
        try {
          sync = await syncLeadSheet(office.id);
        } catch (error) {
          syncError = (error as Error).message;
        }
      }
      res.json({ settings: await getMetaLeadsSettingsView(office.id), sync, syncError });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not save the lead sheet" });
    }
  });

  app.post("/api/meta/leads/sheet/sync", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      res.json(await syncLeadSheet(office.id));
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Lead sheet sync failed" });
    }
  });

  app.post("/api/meta/leads/sync", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const sinceDays = Number((req.body as { sinceDays?: number })?.sinceDays) || 30;
      res.json(await syncMetaLeads(office.id, { sinceDays }));
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Meta lead sync failed" });
    }
  });

  // WhatsApp Business API settings
  app.get("/api/whatsapp/webhook", (req, res) => {
    void handleWhatsAppWebhookGet(req, res);
  });

  app.post("/api/whatsapp/webhook", (req, res) => {
    void handleWhatsAppWebhookPost(req, res);
  });

  app.get("/api/whatsapp/webhook/debug", isAuthenticated, (_req, res) => {
    res.json({ events: getRecentWhatsAppWebhookDebugEvents() });
  });

  app.post("/api/whatsapp/webhook/clear-welcome-cooldown", isAuthenticated, (req, res) => {
    const phone = String((req.body as { phone?: string })?.phone || "").trim();
    if (phone) clearWelcomeCooldownForPhone(phone);
    res.json({ ok: true });
  });

  app.get("/api/whatsapp/settings", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const settings = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      res.json(sanitizeWhatsAppSettingsForClient(settings));
    } catch (error) {
      console.error("Error fetching WhatsApp settings:", error);
      res.status(500).json({ message: "Failed to fetch WhatsApp settings" });
    }
  });

  app.patch("/api/whatsapp/settings", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const existing = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      const incoming = whatsAppSettingsSchema.partial().parse(req.body);

      const merged = mergeWhatsAppSettings({
        ...existing,
        ...incoming,
        accessToken: resolveAccessTokenForSave(incoming.accessToken, existing.accessToken),
        automation: {
          ...existing.automation,
          ...(incoming.automation || {}),
        },
        welcomeTemplateConfig: {
          ...existing.welcomeTemplateConfig,
          ...(incoming.welcomeTemplateConfig || {}),
        },
      });

      const requestOrigin =
        typeof req.get === "function"
          ? `${req.protocol}://${req.get("host")}`
          : undefined;
      let toSave = finalizeWhatsAppSettingsMediaUrls(
        mergeWhatsAppSettings({
          ...merged,
          ...sanitizeWhatsAppMediaFields(merged),
        }),
        requestOrigin,
      );
      try {
        const resolved = await resolveWhatsAppApiConfig(merged);
        if (resolved?.wabaId) {
          toSave = { ...merged, wabaId: resolved.wabaId };
        }
      } catch {
        // WABA auto-detect is best-effort on save; test/sync will retry.
      }

      const updated = await storage.updateOffice(office.id, {
        whatsappSettings: toSave,
      } as Parameters<typeof storage.updateOffice>[1]);

      if (!updated) {
        return res.status(404).json({ message: "Office not found" });
      }

      const saved = mergeWhatsAppSettings(
        (updated as { whatsappSettings?: unknown }).whatsappSettings,
      );
      res.json(sanitizeWhatsAppSettingsForClient(saved));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating WhatsApp settings:", error);
      res.status(500).json({ message: "Failed to update WhatsApp settings" });
    }
  });

  app.post("/api/whatsapp/templates/sync", isAuthenticated, async (req: any, res) => {
    const userId = req.user.id;
    let phoneNumberId: string | undefined;
    let wabaId: string | undefined;

    try {
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const saved = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      const body = z
        .object({
          phoneNumberId: z.string().optional(),
          wabaId: z.string().optional(),
          accessToken: z.string().optional(),
        })
        .parse(req.body || {});

      const settings = mergeWhatsAppSettings({
        ...saved,
        phoneNumberId: body.phoneNumberId?.trim() || saved.phoneNumberId,
        wabaId: body.wabaId?.trim() || saved.wabaId,
        accessToken: resolveAccessTokenForSave(body.accessToken, saved.accessToken),
      });
      phoneNumberId = settings.phoneNumberId;

      if (!configFromSettings(settings)) {
        return res.status(400).json({
          message: "Configure Phone Number ID and Access Token before syncing templates.",
          step: "validate_settings",
        });
      }

      console.info("[WhatsApp sync] Resolving WABA from phone number", {
        officeId: office.id,
        phoneNumberId: settings.phoneNumberId,
      });

      const config = await resolveWhatsAppApiConfig(settings);
      if (!config) {
        return res.status(400).json({
          message: "Configure Phone Number ID and Access Token before syncing templates.",
          step: "resolve_config",
        });
      }
      wabaId = config.wabaId;

      console.info("[WhatsApp sync] Fetching templates", {
        officeId: office.id,
        phoneNumberId: config.phoneNumberId,
        wabaId: config.wabaId,
      });

      const templates = await fetchWhatsAppTemplates(config);
      const updatedSettings = {
        ...settings,
        wabaId: config.wabaId,
        templates,
        lastSyncedAt: new Date().toISOString(),
      };

      await storage.updateOffice(office.id, {
        whatsappSettings: updatedSettings,
      } as Parameters<typeof storage.updateOffice>[1]);

      console.info("[WhatsApp sync] Success", {
        officeId: office.id,
        wabaId: config.wabaId,
        templateCount: templates.length,
      });

      res.json({
        templates,
        wabaId: config.wabaId,
        lastSyncedAt: updatedSettings.lastSyncedAt,
      });
    } catch (error) {
      const meta = formatMetaGraphError(error);
      console.error("[WhatsApp sync] Failed", {
        userId,
        phoneNumberId,
        wabaId,
        step: meta.requestPath?.includes("message_templates")
          ? "fetch_templates"
          : meta.requestPath?.includes("debug_token") || meta.requestPath?.includes("resolve_waba")
            ? "resolve_waba"
            : "unknown",
        message: meta.message,
        metaType: meta.type,
        metaCode: meta.code,
        metaSubcode: meta.error_subcode,
        fbtraceId: meta.fbtrace_id,
        httpStatus: meta.httpStatus,
        requestPath: meta.requestPath,
        raw: meta.raw,
      });
      res.status(500).json({
        message: meta.message,
        step: meta.requestPath?.includes("message_templates")
          ? "fetch_templates"
          : meta.requestPath?.includes("debug_token") || meta.requestPath?.includes("resolve_waba")
            ? "resolve_waba"
            : "sync",
        details: {
          type: meta.type,
          code: meta.code,
          error_subcode: meta.error_subcode,
          fbtrace_id: meta.fbtrace_id,
          httpStatus: meta.httpStatus,
          requestPath: meta.requestPath,
          phoneNumberId,
          wabaId,
        },
      });
    }
  });

  app.post("/api/whatsapp/templates/otp", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const saved = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      const body = z
        .object({
          phoneNumberId: z.string().optional(),
          wabaId: z.string().optional(),
          accessToken: z.string().optional(),
        })
        .parse(req.body || {});

      const settings = mergeWhatsAppSettings({
        ...saved,
        phoneNumberId: body.phoneNumberId?.trim() || saved.phoneNumberId,
        wabaId: body.wabaId?.trim() || saved.wabaId,
        accessToken: resolveAccessTokenForSave(body.accessToken, saved.accessToken),
      });

      if (!configFromSettings(settings)) {
        return res.status(400).json({
          message: "Save Phone Number ID and Access Token, then Test Connection before creating the OTP template.",
        });
      }

      const config = await resolveWhatsAppApiConfig(settings);
      if (!config?.wabaId) {
        return res.status(400).json({
          message:
            "Could not resolve your WhatsApp Business Account ID. Test Connection first, then try again.",
        });
      }

      const created = await createWhatsAppAuthenticationOtpTemplate(config, {
        name: CUSTOMER_OTP_TEMPLATE_NAME,
      });
      const templates = await fetchWhatsAppTemplates(config);
      const matched = templates.find(
        (template) =>
          template.name === created.name &&
          (template.language === created.language ||
            template.language.split("_")[0] === created.language.split("_")[0]),
      );
      const languageCode = matched?.language || created.language;
      const updatedSettings = mergeWhatsAppSettings({
        ...settings,
        enabled: true,
        wabaId: config.wabaId,
        templates,
        lastSyncedAt: new Date().toISOString(),
        automation: {
          ...settings.automation,
          customer_otp: {
            enabled: true,
            templateName: created.name,
            languageCode,
            replyOnInboundGreeting: false,
          },
        },
      });

      await storage.updateOffice(office.id, {
        whatsappSettings: updatedSettings,
      } as Parameters<typeof storage.updateOffice>[1]);

      res.json({
        templateName: created.name,
        language: languageCode,
        status: matched?.status || created.status || "PENDING",
        alreadyExisted: created.alreadyExisted,
        wabaId: config.wabaId,
        settings: sanitizeWhatsAppSettingsForClient(updatedSettings),
      });
    } catch (error) {
      const meta = formatMetaGraphError(error);
      console.error("[WhatsApp OTP template] Failed", meta);
      res.status(500).json({ message: meta.message });
    }
  });

  app.post("/api/whatsapp/connection/test", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const saved = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      const body = z
        .object({
          phoneNumberId: z.string().optional(),
          wabaId: z.string().optional(),
          accessToken: z.string().optional(),
        })
        .parse(req.body || {});

      const settings = mergeWhatsAppSettings({
        ...saved,
        phoneNumberId: body.phoneNumberId?.trim() || saved.phoneNumberId,
        wabaId: body.wabaId?.trim() || saved.wabaId,
        accessToken: resolveAccessTokenForSave(body.accessToken, saved.accessToken),
      });

      const baseConfig = configFromSettings(settings);
      if (!baseConfig) {
        return res.status(400).json({
          message: "Configure Phone Number ID and Access Token before testing.",
        });
      }

      const result = await testWhatsAppConnection(baseConfig, settings);

      if (result.wabaId) {
        await storage.updateOffice(office.id, {
          whatsappSettings: { ...settings, wabaId: result.wabaId },
        } as Parameters<typeof storage.updateOffice>[1]);
      }

      res.json(result);
    } catch (error) {
      const meta = formatMetaGraphError(error);
      console.error("[WhatsApp connection test] Failed", {
        userId: req.user.id,
        message: meta.message,
        metaType: meta.type,
        metaCode: meta.code,
        fbtraceId: meta.fbtrace_id,
        requestPath: meta.requestPath,
        raw: meta.raw,
      });
      res.status(500).json({
        message: meta.message,
        step: "connection_test",
        details: {
          type: meta.type,
          code: meta.code,
          error_subcode: meta.error_subcode,
          fbtrace_id: meta.fbtrace_id,
          requestPath: meta.requestPath,
        },
      });
    }
  });

  app.post("/api/whatsapp/messages/test", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const body = z
        .object({
          to: z.string().min(10, "Valid phone number required"),
          messageType: z.enum(["template", "text"]).default("template"),
          templateName: z.string().optional(),
          languageCode: z.string().default("en"),
          text: z.string().optional(),
          bodyParams: z.array(z.string()).optional(),
          headerParams: z.array(z.string()).optional(),
          buttonParams: z.array(z.string()).optional(),
          headerMediaUrl: z.string().optional(),
          /** Document-header templates: attach this shipment's XGoo invoice PDF (booking ID). */
          invoiceBookingNumber: z.string().optional(),
          defaultHeaderMediaUrl: z.string().optional(),
          defaultHeaderMediaPath: z.string().optional(),
          publicAppBaseUrl: z.string().optional(),
          welcomeTemplateConfig: whatsAppSettingsSchema.shape.welcomeTemplateConfig.optional(),
          phoneNumberId: z.string().optional(),
          wabaId: z.string().optional(),
          accessToken: z.string().optional(),
          apiVersion: z.string().optional(),
        })
        .superRefine((data, ctx) => {
          if (data.messageType === "template" && !data.templateName?.trim()) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Template name is required for template messages",
              path: ["templateName"],
            });
          }
          if (data.messageType === "text" && !data.text?.trim()) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Message text is required for custom text messages",
              path: ["text"],
            });
          }
        })
        .parse(req.body);

      const saved = mergeWhatsAppSettings(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
      );
      const requestOrigin =
        typeof req.get === "function"
          ? `${req.protocol}://${req.get("host")}`
          : undefined;
      const settings = finalizeWhatsAppSettingsMediaUrls(
        mergeWhatsAppSettings({
          ...saved,
          phoneNumberId: body.phoneNumberId?.trim() || saved.phoneNumberId,
          wabaId: body.wabaId?.trim() || saved.wabaId,
          accessToken: resolveAccessTokenForSave(body.accessToken, saved.accessToken),
          apiVersion: body.apiVersion?.trim() || saved.apiVersion,
          defaultHeaderMediaUrl:
            body.defaultHeaderMediaUrl?.trim() || saved.defaultHeaderMediaUrl,
          defaultHeaderMediaPath:
            body.defaultHeaderMediaPath?.trim() || saved.defaultHeaderMediaPath,
          publicAppBaseUrl: body.publicAppBaseUrl?.trim() || saved.publicAppBaseUrl,
          welcomeTemplateConfig: body.welcomeTemplateConfig
            ? { ...saved.welcomeTemplateConfig, ...body.welcomeTemplateConfig }
            : saved.welcomeTemplateConfig,
        }),
        requestOrigin,
      );
      const config = configFromSettings(settings);
      if (!config) {
        return res.status(400).json({ message: "WhatsApp is not fully configured." });
      }

      const templateMeta =
        body.messageType === "template"
          ? enrichTemplateForSend(
              getTemplateDefinition(
                settings.templates,
                body.templateName!.trim(),
                body.languageCode,
              ),
              body.templateName!.trim(),
              settings,
            )
          : undefined;

      // Document-header template + booking ID → attach that shipment's invoice PDF (not the logo).
      let invoiceDoc: { mediaId: string; filename: string } | undefined;
      const invoiceRef = body.invoiceBookingNumber?.trim();
      if (
        body.messageType === "template" &&
        invoiceRef &&
        (templateMeta?.headerFormat || "").toUpperCase() === "DOCUMENT"
      ) {
        const found = await storage.getShipmentByOfficeAndTracking(office.id, invoiceRef);
        if (!found) {
          return res.status(404).json({ message: `No shipment found for booking ID ${invoiceRef}.` });
        }
        const pdf = buildShipmentInvoicePdf(found, office);
        const filename = invoiceFileName(found);
        const mediaId = await uploadWhatsAppMedia(config, {
          bytes: pdf,
          mimeType: "application/pdf",
          filename,
        });
        invoiceDoc = { mediaId, filename };
      }

      const headerMediaUrl = invoiceDoc
        ? `invoice:${invoiceDoc.filename}`
        : resolveMessagingHeaderMediaUrl(
            settings,
            templateMeta,
            body.templateName?.trim() || "",
            body.headerMediaUrl,
            resolveAppBaseUrl(settings, requestOrigin),
          );

      const welcomeDefaults =
        body.messageType === "template" && body.templateName?.trim()
          ? applyWelcomeTemplateDefaults(settings, body.templateName.trim(), {
              bodyParams: body.bodyParams,
              buttonParams: body.buttonParams,
            })
          : undefined;

      const resolvedParams =
        body.messageType === "template" && templateMeta
          ? resolveTemplateSendParams(templateMeta, {
              bodyParams: welcomeDefaults?.bodyParams ?? body.bodyParams,
              headerParams: body.headerParams,
              buttonParams: welcomeDefaults?.buttonParams ?? body.buttonParams,
              headerMediaUrl: body.headerMediaUrl || headerMediaUrl,
              defaultHeaderMediaUrl: settings.defaultHeaderMediaUrl,
            })
          : undefined;

      const effectiveHeaderMediaUrl =
        resolvedParams?.headerMediaUrl ||
        headerMediaUrl ||
        resolveMessagingHeaderMediaUrl(
          settings,
          templateMeta,
          body.templateName?.trim() || "",
          undefined,
          resolveAppBaseUrl(settings, requestOrigin),
        );

      if (body.messageType === "template") {
        const expectedCounts = {
          bodyParamCount: templateMeta?.bodyParamCount ?? body.bodyParams?.length ?? 0,
          headerParamCount: templateNeedsHeaderMedia(templateMeta)
            ? 0
            : templateMeta?.headerParamCount ?? body.headerParams?.length ?? 0,
          buttonParamCount: templateMeta?.buttonParamCount ?? body.buttonParams?.length ?? 0,
          headerMediaRequired: templateNeedsHeaderMedia(templateMeta),
          headerFormat: templateMeta?.headerFormat,
          templateName: body.templateName?.trim(),
        };
        const paramValues = {
          bodyParams: resolvedParams?.bodyParams || body.bodyParams || [],
          headerParams: resolvedParams?.headerParams || body.headerParams || [],
          buttonParams: resolvedParams?.buttonParams || body.buttonParams || [],
          headerMediaUrl: effectiveHeaderMediaUrl,
        };
        if (!templateParamsFilled(expectedCounts, paramValues)) {
          const parts: string[] = [];
          if (expectedCounts.headerMediaRequired) {
            parts.push(
              `1 ${(templateMeta?.headerFormat || "image").toLowerCase()} header URL (public HTTPS link)`,
            );
          } else if (expectedCounts.headerParamCount > 0) {
            parts.push(`${expectedCounts.headerParamCount} header`);
          }
          if (expectedCounts.bodyParamCount > 0) {
            parts.push(`${expectedCounts.bodyParamCount} body`);
          }
          if (expectedCounts.buttonParamCount > 0) {
            parts.push(`${expectedCounts.buttonParamCount} button`);
          }
          const hint = templateMeta
            ? ` (${describeTemplateParameterRequirements(templateMeta)})`
            : "";
          return res.status(400).json({
            message: `Template requires ${parts.join(", ")} parameter(s). Fill all parameter fields before sending.${hint}`,
          });
        }
      }

      const toPhone = normalizeWhatsAppPhone(body.to);
      let fromDisplayNumber: string | undefined;
      try {
        const connection = await testWhatsAppConnection(config);
        fromDisplayNumber = connection.displayPhoneNumber;
      } catch {
        // optional context for delivery hints
      }

      let headerMediaReachable: boolean | undefined;
      let headerMediaError: string | undefined;
      if (
        body.messageType === "template" &&
        !invoiceDoc &&
        effectiveHeaderMediaUrl &&
        templateNeedsHeaderMedia(templateMeta)
      ) {
        // Images uploaded on this server are sent to Meta as a file, so the link isn't used.
        const mediaCheck: Awaited<ReturnType<typeof verifyHeaderMediaReachable>> = localUploadedImagePath(
          effectiveHeaderMediaUrl,
        )
          ? { ok: true }
          : await verifyHeaderMediaReachable(effectiveHeaderMediaUrl);
        headerMediaReachable = mediaCheck.ok;
        headerMediaError = mediaCheck.error;
        if (!mediaCheck.ok) {
          return res.status(400).json({
            message:
              mediaCheck.error ||
              "Header image URL is not reachable by Meta. Fix the image URL before sending.",
            deliveryPreflight: buildWhatsAppDeliveryPreflight({
              toPhone,
              headerMediaUrl: effectiveHeaderMediaUrl,
              bodyParams: resolvedParams?.bodyParams || body.bodyParams,
              bodyParamCount: templateMeta?.bodyParamCount,
              templateMeta,
              fromDisplayNumber,
              headerMediaReachable: false,
              headerMediaError: mediaCheck.error,
            }),
          });
        }
      }

      const deliveryPreflight =
        body.messageType === "template"
          ? buildWhatsAppDeliveryPreflight({
              toPhone,
              headerMediaUrl: effectiveHeaderMediaUrl,
              bodyParams: resolvedParams?.bodyParams || body.bodyParams,
              bodyParamCount: templateMeta?.bodyParamCount,
              templateMeta,
              fromDisplayNumber,
              headerMediaReachable,
              headerMediaError,
            })
          : undefined;

      let components =
        body.messageType === "template"
          ? buildWhatsAppTemplateComponents({
              template: templateMeta,
              bodyParams: resolvedParams?.bodyParams || body.bodyParams,
              headerParams: resolvedParams?.headerParams || body.headerParams,
              buttonParams: resolvedParams?.buttonParams || body.buttonParams,
              headerMediaUrl: invoiceDoc ? undefined : effectiveHeaderMediaUrl,
            })
          : undefined;
      if (invoiceDoc) {
        components = [
          {
            type: "header",
            parameters: [
              { type: "document", document: { id: invoiceDoc.mediaId, filename: invoiceDoc.filename } },
            ],
          },
          ...(components || []).filter((c) => c.type !== "header"),
        ];
      }

      const languageCode =
        templateMeta?.language ||
        resolveTemplateLanguageForSend(
          settings.templates,
          body.templateName!.trim(),
          body.languageCode,
        );

      const result =
        body.messageType === "text"
          ? await sendWhatsAppTextMessage(config, {
              to: toPhone,
              text: body.text!.trim(),
            })
          : await sendWhatsAppTemplateMessage(config, {
              to: toPhone,
              templateName: body.templateName!.trim(),
              languageCode,
              components,
            });

      const raw = result.raw as {
        messages?: Array<{ message_status?: string }>;
      };
      const messageStatus = raw.messages?.[0]?.message_status;
      const messageId = result.messageId;
      const webhookStatus = messageId ? getWhatsAppDeliveryStatus(messageId) : undefined;

      res.json({
        ...result,
        messageStatus,
        phoneNumberId: config.phoneNumberId,
        fromDisplayNumber,
        autoFilledParams: resolvedParams,
        deliveryPreflight,
        webhookDeliveryStatus: webhookStatus,
        deliveryHints:
          body.messageType === "text"
            ? buildCustomTextDeliveryHints(fromDisplayNumber)
            : buildWhatsAppDeliveryHints({
                templateMeta,
                fromDisplayNumber,
                messageStatus,
                toPhone,
              }),
        deliveryChecklist:
          body.messageType === "template"
            ? buildWhatsAppDeliveryChecklist({
                templateMeta,
                fromDisplayNumber,
                toPhone,
                messageStatus,
              })
            : undefined,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const meta = formatMetaGraphError(error);
      console.error("[WhatsApp test send] Failed", {
        message: meta.message,
        metaCode: meta.code,
        fbtraceId: meta.fbtrace_id,
        raw: meta.raw,
      });
      res.status(500).json({
        message: meta.message,
        details: {
          code: meta.code,
          fbtrace_id: meta.fbtrace_id,
        },
      });
    }
  });

  app.get("/api/whatsapp/messages/:messageId/delivery-status", isAuthenticated, (req, res) => {
    const messageId = String(req.params.messageId || "").trim();
    if (!messageId) {
      return res.status(400).json({ message: "Message ID required" });
    }
    const status = getWhatsAppDeliveryStatus(messageId);
    if (!status) {
      return res.json({
        messageId,
        status: null,
        detail:
          "No webhook update yet. Configure Meta webhooks to your public URL to see delivered/failed status here. Until then, use WhatsApp Manager → Insights.",
      });
    }
    res.json({
      ...status,
      detail: describeWhatsAppDeliveryStatus(
        status.status,
        status.errorMessage || status.errorTitle,
      ),
    });
  });

  // Branch routes
  app.get("/api/branches", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const branchList = await storage.getBranchesByOffice(scope.officeId);
      if (scope.branchId === undefined) {
        res.json(branchList);
        return;
      }
      if (!scope.branchId) {
        res.json([]);
        return;
      }
      res.json(branchList.filter((branch) => branch.id === scope.branchId));
    } catch (error) {
      console.error("Error fetching branches:", error);
      res.status(500).json({ message: "Failed to fetch branches" });
    }
  });

  app.post("/api/branches", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const validated = await normalizeBranchLocation(branchCreateSchema.parse(req.body));
      const branch = await storage.createBranch({ ...validated, officeId });
      res.json(branch);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating branch:", error);
      res.status(500).json({ message: "Failed to create branch" });
    }
  });

  app.get("/api/branches/:id/relocation", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const existing = await storage.getBranch(req.params.id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      res.json({ request: (await storage.getOpenRelocationRequest(req.params.id)) || null });
    } catch (error) {
      console.error("Error fetching relocation:", error);
      res.status(500).json({ message: "Failed to load relocation request" });
    }
  });

  const relocationRequestSchema = z.object({
    reason: z.string().trim().min(8, "Explain why this Hub needs to move").max(1000),
    proposedAddress: z.string().trim().min(3).max(500),
    proposedCity: z.string().trim().max(100).optional().or(z.literal("")),
    proposedState: z.string().trim().max(100).optional().or(z.literal("")),
    proposedPincode: z.string().trim().max(10).optional().or(z.literal("")),
  });

  app.post("/api/branches/:id/relocation", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const existing = await storage.getBranch(req.params.id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      if (!hubStaffCanEditBranch(req, existing) && !isSuperAdmin(req)) {
        return res.status(403).json({ message: "Only the store manager can request a relocation." });
      }
      const open = await storage.getOpenRelocationRequest(req.params.id);
      if (open) {
        return res.status(400).json({
          message:
            open.status === "approved"
              ? "Command already approved a relocation. Save the new Hub location first."
              : "A relocation request is already waiting for Command.",
        });
      }
      const parsed = relocationRequestSchema.parse(req.body);
      const created = await storage.createRelocationRequest({
        officeId,
        branchId: existing.id,
        requestedByUserId: req.user.id,
        requestedByName: req.user.name || req.user.email || "Store manager",
        reason: parsed.reason,
        proposedAddress: parsed.proposedAddress,
        proposedCity: parsed.proposedCity || null,
        proposedState: parsed.proposedState || null,
        proposedPincode: parsed.proposedPincode || null,
        status: "pending",
      });
      res.json(created);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Validation error" });
      }
      console.error("Error creating relocation request:", error);
      res.status(500).json({ message: "Failed to request relocation" });
    }
  });

  app.patch("/api/branches/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const { id } = req.params;
      const existing = await storage.getBranch(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      if (!hubStaffCanEditBranch(req, existing)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const parsed = branchUpdateSchema.parse(req.body);
      const location = isSuperAdmin(req)
        ? parsed
        : {
            name: parsed.name,
            address: parsed.address,
            city: parsed.city,
            state: parsed.state,
            pincode: parsed.pincode,
            phone: parsed.phone,
            email: parsed.email,
            lat: parsed.lat,
            lng: parsed.lng,
            serviceRadiusKm: parsed.serviceRadiusKm,
          };
      const validated = await normalizeBranchLocation(location);
      const patch = Object.fromEntries(
        Object.entries(validated).filter(([, value]) => value !== undefined),
      );
      const locationKeys = ["address", "city", "state", "pincode", "lat", "lng"] as const;
      const locationChanged = locationKeys.some(
        (key) => patch[key] !== undefined && String(patch[key] ?? "") !== String((existing as any)[key] ?? ""),
      );
      const hasPin = Boolean(existing.lat && existing.lng);
      if (locationChanged && hasPin && !isSuperAdmin(req)) {
        const open = await storage.getOpenRelocationRequest(id);
        if (open?.status !== "approved") {
          return res.status(403).json({
            message: "This Hub location is locked. Request a relocation from Settings, then wait for Command approval.",
          });
        }
      }
      const branch = await storage.updateBranch(id, patch);
      if (locationChanged && hasPin && !isSuperAdmin(req)) {
        const open = await storage.getOpenRelocationRequest(id);
        if (open?.status === "approved") {
          await storage.updateRelocationRequest(open.id, {
            status: "completed",
            reviewedAt: open.reviewedAt || new Date(),
          });
        }
      }
      res.json(branch);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating branch:", error);
      res.status(500).json({ message: "Failed to update branch" });
    }
  });

  app.delete("/api/branches/:id", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const { id } = req.params;
      const existing = await storage.getBranch(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      const deleted = await storage.deleteBranch(id);
      if (!deleted) {
        return res.status(400).json({ message: "Cannot delete the only branch" });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting branch:", error);
      res.status(500).json({ message: "Failed to delete branch" });
    }
  });

  app.post("/api/branches/:id/service-areas", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const { id } = req.params;
      const branch = await storage.getBranch(id);
      if (!branch || branch.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      const validated = serviceAreaCreateSchema.parse(req.body);
      const area = await storage.createBranchServiceArea({
        branchId: id,
        pincode: validated.pincode,
        radiusKm: validated.radiusKm != null ? String(validated.radiusKm) : "0",
        label: validated.label,
      });
      res.json(area);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating service area:", error);
      res.status(500).json({ message: "Failed to add service pincode" });
    }
  });

  app.patch("/api/branches/:branchId/service-areas/:areaId", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const { branchId, areaId } = req.params;
      const branch = await storage.getBranch(branchId);
      if (!branch || branch.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      const validated = serviceAreaUpdateSchema.parse(req.body);
      const patch: Record<string, unknown> = { ...validated };
      if (validated.radiusKm != null) patch.radiusKm = String(validated.radiusKm);
      const area = await storage.updateBranchServiceArea(areaId, patch);
      if (!area) return res.status(404).json({ message: "Service area not found" });
      res.json(area);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating service area:", error);
      res.status(500).json({ message: "Failed to update service pincode" });
    }
  });

  app.delete("/api/branches/:branchId/service-areas/:areaId", isAuthenticated, superAdminOnly, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const { branchId, areaId } = req.params;
      const branch = await storage.getBranch(branchId);
      if (!branch || branch.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }
      await storage.deleteBranchServiceArea(areaId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting service area:", error);
      res.status(500).json({ message: "Failed to delete service pincode" });
    }
  });

  // ---------------------------------------------------------------------------
  // Google Maps Platform proxy endpoints (Public & Authenticated)
  // ---------------------------------------------------------------------------

  app.get("/api/public/maps-config", (_req: Request, res: Response) => {
    const browserKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
      ""
    ).trim();
    res.json({
      configured: Boolean(getGoogleMapsApiKey() || browserKey),
      browserKey,
    });
  });

  app.get("/api/maps/interactive", (req: Request, res: Response) => {
    const parsed = parseInteractiveMapQuery(req.query as Record<string, unknown>);
    if (parsed.lat < -90 || parsed.lat > 90 || parsed.lng < -180 || parsed.lng > 180) {
      return res.status(400).type("html").send("Invalid map coordinates");
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(
      renderGoogleMapsInteractivePage({
        lat: parsed.lat,
        lng: parsed.lng,
        zoom: parsed.zoom,
        markerLat: parsed.markerLat,
        markerLng: parsed.markerLng,
        markerColor: typeof req.query.color === "string" ? req.query.color : "#FF4907",
      }),
    );
  });

  app.get("/api/maps/route-view", (req: Request, res: Response) => {
    const parsed = parseRouteViewQuery(req.query as Record<string, unknown>);
    if (parsed.destLat < -90 || parsed.destLat > 90 || parsed.destLng < -180 || parsed.destLng > 180) {
      return res.status(400).type("html").send("Invalid map coordinates");
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(renderPickupRoutePage(parsed));
  });

  app.get("/api/maps/static", async (req: Request, res: Response) => {
    try {
      const lat = parseFloat(String(req.query.lat ?? ""));
      const lng = parseFloat(String(req.query.lng ?? ""));
      const zoom = Math.min(20, Math.max(1, parseInt(String(req.query.zoom || "15"), 10) || 15));
      const width = Math.min(640, Math.max(64, parseInt(String(req.query.w || "640"), 10) || 640));
      const height = Math.min(640, Math.max(64, parseInt(String(req.query.h || "400"), 10) || 400));
      const circleKmRaw = parseFloat(String(req.query.circleKm || ""));
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ message: "Invalid map coordinates" });
      }

      const parseMarker = (raw: unknown, color: string, label: string) => {
        const text = String(raw || "");
        if (!text.includes(",")) return null;
        const [latText, lngText] = text.split(",");
        const markerLat = parseFloat(latText);
        const markerLng = parseFloat(lngText);
        if (!Number.isFinite(markerLat) || !Number.isFinite(markerLng)) return null;
        return { lat: markerLat, lng: markerLng, color, label };
      };

      const markers = [
        parseMarker(req.query.m, "0xFF4907", ""),
        parseMarker(req.query.p, "0xFF4907", "P"),
        parseMarker(req.query.d, "0x16A34A", "D"),
      ].filter((marker): marker is NonNullable<typeof marker> => Boolean(marker));

      const image = await fetchGoogleStaticMap({
        lat,
        lng,
        zoom,
        width,
        height,
        markers,
        circleKm: Number.isFinite(circleKmRaw) ? circleKmRaw : null,
      });
      if (!image) {
        return res.status(502).json({ message: "Google Static Map is unavailable" });
      }
      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "public, max-age=120");
      res.send(image.buffer);
    } catch (error) {
      console.error("Maps static error:", error);
      res.status(500).json({ message: "Static map failed" });
    }
  });

  // Geocode address search
  app.get("/api/maps/geocode", async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || "").trim();
      const limit = Math.min(10, Math.max(1, parseInt(String(req.query.limit || "5"), 10)));
      if (q.length < 2) {
        return res.json([]);
      }
      const results = await searchIndianAddresses(q, limit);
      res.json(results);
    } catch (error) {
      console.error("Maps geocode error:", error);
      res.status(500).json({ message: "Address geocode failed" });
    }
  });

  // Reverse geocode (lat/lng -> formatted address, city, state, pincode)
  app.get("/api/maps/reverse-geocode", async (req: Request, res: Response) => {
    try {
      const lat = parseFloat(String(req.query.lat));
      const lng = parseFloat(String(req.query.lng));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return res.status(400).json({ message: "Invalid coordinates" });
      }
      const result = await reverseGeocodeLatLng(lat, lng);
      if (!result) {
        return res.status(404).json({ message: "Could not resolve coordinates to an address" });
      }
      res.json(result);
    } catch (error) {
      console.error("Maps reverse geocode error:", error);
      res.status(500).json({ message: "Reverse geocode failed" });
    }
  });

  // Places Autocomplete
  app.get("/api/maps/autocomplete", async (req: Request, res: Response) => {
    try {
      const input = String(req.query.q || req.query.input || "").trim();
      const country = String(req.query.country || "IN").trim();
      if (input.length < 2) {
        return res.json([]);
      }
      const predictions = await getPlacesAutocomplete(input, country);
      res.json(predictions);
    } catch (error) {
      console.error("Maps autocomplete error:", error);
      res.status(500).json({ message: "Places autocomplete failed" });
    }
  });

  app.get("/api/booking/item-catalog", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      await ensureHubBookingColumns();
      const worldFirst = String(req.query.source || "").toLowerCase() === "world-first";
      const query = String(req.query.q || "");
      if (worldFirst) {
        res.json({ items: searchWorldFirstItems(query, [], 40) });
        return;
      }
      const rows = await db
        .select({
          products: shipments.products,
          contentDescription: shipments.contentDescription,
        })
        .from(shipments)
        .where(eq(shipments.officeId, officeId))
        .orderBy(desc(shipments.bookedAt))
        .limit(80);
      const history: HsnCatalogItem[] = [];
      for (const row of rows) {
        const products = Array.isArray(row.products) ? row.products : [];
        for (const product of products) {
          if (!product || typeof product !== "object") continue;
          const record = product as { name?: unknown; hsn?: unknown };
          const name = String(record.name || "").trim();
          if (!name) continue;
          const stored = String(record.hsn || "").trim();
          history.push({ name, hsn: stored || searchHsnCatalog(name, 1)[0]?.hsn || "" });
        }
        const content = String(row.contentDescription || "").trim();
        if (content) {
          history.push({
            name: content,
            hsn: searchHsnCatalog(content, 1)[0]?.hsn || "",
          });
        }
      }
      res.json({ items: mergeHsnItems(history, query, 40) });
    } catch (error) {
      console.error("Booking item catalog error:", error);
      res.status(500).json({ message: "Failed to load item catalog" });
    }
  });

  // Route / Directions (distance, travel duration, polyline points)
  app.get("/api/maps/route", async (req: Request, res: Response) => {
    try {
      const originLat = parseFloat(String(req.query.originLat));
      const originLng = parseFloat(String(req.query.originLng));
      const destLat = parseFloat(String(req.query.destLat));
      const destLng = parseFloat(String(req.query.destLng));

      if (
        !Number.isFinite(originLat) ||
        !Number.isFinite(originLng) ||
        !Number.isFinite(destLat) ||
        !Number.isFinite(destLng)
      ) {
        return res.status(400).json({ message: "Invalid route coordinates" });
      }

      const route = await getDirectionsRoute(originLat, originLng, destLat, destLng);
      if (!route) {
        return res.status(404).json({ message: "Could not calculate route" });
      }
      res.json(route);
    } catch (error) {
      console.error("Maps route error:", error);
      res.status(500).json({ message: "Route calculation failed" });
    }
  });

  // Legacy / backward-compatible geocode routes
  app.get("/api/geocode/search", async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || "").trim();
      const country = String(req.query.country || "IN").trim();
      if (q.length < 2) {
        return res.json([]);
      }
      const results =
        country && country.toUpperCase() !== "IN"
          ? await searchInternationalAddresses(country, q, 6)
          : await searchIndianAddresses(q, 6);
      res.json(results);
    } catch (error) {
      console.error("Geocode search error:", error);
      res.status(500).json({ message: "Address search failed" });
    }
  });

  app.get("/api/geocode/reverse", async (req: Request, res: Response) => {
    try {
      const lat = parseFloat(String(req.query.lat));
      const lng = parseFloat(String(req.query.lng));
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        return res.status(400).json({ message: "Invalid coordinates" });
      }
      const result = await reverseGeocodeLatLng(lat, lng);
      if (!result) {
        return res.status(404).json({ message: "Could not resolve address" });
      }
      res.json(result);
    } catch (error) {
      console.error("Reverse geocode error:", error);
      res.status(500).json({ message: "Reverse geocode failed" });
    }
  });

  // Demo / sample data
  app.get("/api/demo-data/status", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const status = await storage.getDemoDataStatus(officeId);
      res.json(status);
    } catch (error) {
      console.error("Error fetching demo data status:", error);
      res.status(500).json({ message: "Failed to fetch demo data status" });
    }
  });

  app.post("/api/demo-data/seed", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      await storage.seedData(officeId);
      const status = await storage.getDemoDataStatus(officeId);
      res.json({ success: true, ...status });
    } catch (error) {
      console.error("Error seeding demo data:", error);
      const message =
        error instanceof Error ? error.message : "Failed to load sample data";
      res.status(500).json({ message });
    }
  });

  app.delete("/api/demo-data", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      await storage.clearDemoData(officeId);
      res.json({ success: true, hasDemoData: false });
    } catch (error) {
      console.error("Error clearing demo data:", error);
      res.status(500).json({ message: "Failed to remove sample data" });
    }
  });

  // Dashboard stats
  app.get("/api/dashboard/stats", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const parsed = parseShipmentAnalyticsFilters(req.query as Record<string, unknown>);
      const defaults = resolveAnalyticsDateRange("this_month");
      const filters: ShipmentAnalyticsFilters = {
        from: parsed.from || defaults.from,
        to: parsed.to || defaults.to,
        partnerId: parsed.partnerId,
        shipmentType: parsed.shipmentType,
        importSource: parsed.importSource,
      };
      const stats = await storage.getDashboardStats(scope.officeId, scope.branchId, filters);
      res.json(stats);
    } catch (error) {
      console.error("Error fetching dashboard stats:", error);
      res.status(500).json({ message: "Failed to fetch stats" });
    }
  });

  // Customer routes
  app.get("/api/customers", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const customers = await storage.getCustomersByOffice(scope.officeId, scope.branchId);
      res.json(customers);
    } catch (error) {
      console.error("Error fetching customers:", error);
      res.status(500).json({ message: "Failed to fetch customers" });
    }
  });

  // Shipment counts per customer across From (shipper) and To (consignee) links.
  app.get("/api/customers/shipment-counts", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      res.json(await storage.getBookedByCustomerShipmentCounts(scope.officeId, scope.branchId));
    } catch (error) {
      console.error("Error fetching customer shipment counts:", error);
      res.status(500).json({ message: "Failed to fetch shipment counts" });
    }
  });

  app.post("/api/customers", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const validated = customerCreateSchema.parse(req.body);
      const customer = await storage.createCustomer({
        ...validated,
        officeId: scope.officeId,
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
      });
      res.json(customer);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating customer:", error);
      res.status(500).json({ message: "Failed to create customer" });
    }
  });

  app.post("/api/customers/upsert", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const validated = customerCreateSchema.pick({
        name: true,
        phone: true,
        email: true,
        address: true,
        city: true,
        state: true,
        pincode: true,
        gstNumber: true,
      }).parse(req.body);
      const customer = await storage.upsertOfficeCustomer(scope.officeId, scope.branchId, validated);
      res.json(customer);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error upserting customer:", error);
      res.status(500).json({ message: "Failed to save contact" });
    }
  });

  app.patch("/api/customers/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      // Verify ownership
      const existing = await storage.getCustomer(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = customerCreateSchema.partial().parse(req.body);
      const customer = await storage.updateCustomer(id, validated);
      if (!customer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.json(customer);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating customer:", error);
      res.status(500).json({ message: "Failed to update customer" });
    }
  });

  app.delete("/api/customers/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      // Verify ownership
      const existing = await storage.getCustomer(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      await storage.deleteCustomer(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting customer:", error);
      res.status(500).json({ message: "Failed to delete customer" });
    }
  });

  // Courier Partner routes
  app.get("/api/partners", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const partners = await storage.ensureHubBookingPartners(officeId);
      res.json(partners);
    } catch (error) {
      console.error("Error fetching partners:", error);
      res.status(500).json({ message: "Failed to fetch partners" });
    }
  });

  app.post("/api/partners", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);
      const validated = partnerCreateSchema.parse(req.body);
      const partner = await storage.createPartner({
        ...validated,
        officeId,
        portalUrl: validated.portalUrl || null,
        bookingMethod:
          validated.bookingMethod || defaultBookingMethodForPartner(validated.code, validated.name),
      });
      res.json(partner);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      if (error && typeof error === "object" && "code" in error && (error as any).code === "23505") {
        return res.status(409).json({
          message: "A partner with the same unique value already exists (likely code or email).",
        });
      }
      console.error("Error creating partner:", error);
      res.status(500).json({ message: "Failed to create partner" });
    }
  });

  app.patch("/api/partners/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      // Verify ownership
      const existing = await storage.getPartner(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = partnerCreateSchema.partial().parse(req.body);
      const partner = await storage.updatePartner(id, {
        ...validated,
        ...(validated.portalUrl !== undefined
          ? { portalUrl: validated.portalUrl || null }
          : {}),
      });
      if (!partner) {
        return res.status(404).json({ message: "Partner not found" });
      }
      res.json(partner);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      if (error && typeof error === "object" && "code" in error && (error as any).code === "23505") {
        return res.status(409).json({
          message: "Update conflicts with an existing partner (duplicate code/email).",
        });
      }
      console.error("Error updating partner:", error);
      res.status(500).json({ message: "Failed to update partner" });
    }
  });

  app.delete("/api/partners/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      // Verify ownership
      const existing = await storage.getPartner(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      await storage.deletePartner(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting partner:", error);
      res.status(500).json({ message: "Failed to delete partner" });
    }
  });

  const tariffUploadSchema = z.object({
    label: z.string().min(1, "Tariff cycle name is required"),
    courierPartnerId: z.string().optional(),
    validFrom: z.string().optional(),
    validTo: z.string().optional(),
    activate: z.enum(["true", "false"]).optional(),
    compareVersionId: z.string().optional(),
  });

  function readTariffUploadMeta(req: any) {
    const raw = { ...(req.query ?? {}), ...(req.body ?? {}) };
    return {
      label: typeof raw.label === "string" ? raw.label : String(raw.label ?? ""),
      courierPartnerId: raw.courierPartnerId || undefined,
      validFrom: raw.validFrom || undefined,
      validTo: raw.validTo || undefined,
      activate: raw.activate || undefined,
      compareVersionId: raw.compareVersionId || undefined,
    };
  }

  const pricingQuoteSchema = z.object({
    courierPartnerId: z.string().optional(),
    serviceType: z.enum(["air", "surface"]),
    shipmentType: z.string().optional(),
    packageType: z.enum(["document", "package"]).optional(),
    originCountry: z.string().optional(),
    destinationCountry: z.string().optional(),
    senderPincode: z.string().optional(),
    receiverPincode: z.string().optional(),
    weight: z.union([z.string(), z.number()]),
    length: z.union([z.string(), z.number()]).optional().nullable(),
    width: z.union([z.string(), z.number()]).optional().nullable(),
    height: z.union([z.string(), z.number()]).optional().nullable(),
    insurance: z.boolean().optional(),
    declaredValue: z.union([z.string(), z.number()]).optional().nullable(),
    weightRoundOff: z.union([z.boolean(), z.enum(["off", "ceil_kg"])]).optional(),
  });

  // Tariff & pricing routes
  app.get("/api/tariffs/template", isAuthenticated, (_req, res) => {
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="xgoo-tariff-template.csv"');
    res.send(TARIFF_CSV_TEMPLATE);
  });

  app.get("/api/tariffs", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const versions = await storage.getTariffVersionsByOffice(officeId);
      res.json(versions);
    } catch (error) {
      console.error("Error fetching tariffs:", error);
      res.status(500).json({ message: "Failed to fetch tariffs" });
    }
  });

  app.get("/api/tariffs/rate-card", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const card = await storage.getConsolidatedRateCard(officeId);
      res.json({
        rowCount: card.rows.length,
        sheetCount: card.versions.length,
        sheets: card.versions.map((version) => ({
          id: version.id,
          label: version.label,
          status: version.status,
          validFrom: version.validFrom,
          validTo: version.validTo,
          partnerName: version.partnerName || null,
        })),
        rows: card.rows,
        validFrom: card.versions
          .map((version) => version.validFrom)
          .filter(Boolean)
          .sort((a, b) => new Date(a as Date).getTime() - new Date(b as Date).getTime())[0] || null,
        validTo: card.versions
          .map((version) => version.validTo)
          .filter(Boolean)
          .sort((a, b) => new Date(b as Date).getTime() - new Date(a as Date).getTime())[0] || null,
      });
    } catch (error) {
      console.error("Error building rate card:", error);
      res.status(500).json({ message: "Failed to build the XGoo rate card" });
    }
  });

  app.post("/api/tariffs", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const label = String(req.body?.label || "").trim();
      if (!label) {
        return res.status(400).json({ message: "Sheet name is required" });
      }
      const validFrom = req.body?.validFrom
        ? new Date(req.body.validFrom)
        : new Date();
      const validTo = req.body?.validTo
        ? new Date(req.body.validTo)
        : new Date(validFrom.getTime() + 15 * 24 * 60 * 60 * 1000);
      const version = await storage.createTariffVersion({
        officeId,
        courierPartnerId: req.body?.courierPartnerId || null,
        label,
        fileName: null,
        fileUrl: null,
        validFrom,
        validTo,
        status: "draft",
        rowCount: 0,
        uploadedBy: req.user.id,
      });
      res.status(201).json(version);
    } catch (error) {
      console.error("Error creating tariff sheet:", error);
      res.status(500).json({ message: "Failed to create tariff sheet" });
    }
  });

  app.patch("/api/tariffs/:id", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff sheet not found" });
      }
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.label === "string") {
        const label = req.body.label.trim();
        if (!label) {
          return res.status(400).json({ message: "Sheet name cannot be empty" });
        }
        patch.label = label;
      }
      if (req.body?.columnConfig != null) {
        patch.columnConfig = req.body.columnConfig;
      }
      if (typeof req.body?.status === "string") {
        patch.status = req.body.status;
      }
      if (Object.keys(patch).length === 0) {
        return res.status(400).json({ message: "No updates provided" });
      }
      const updated = await storage.updateTariffVersion(version.id, patch as any);
      res.json(updated);
    } catch (error) {
      console.error("Error updating tariff sheet:", error);
      res.status(500).json({ message: "Failed to update tariff sheet" });
    }
  });

  app.get("/api/tariffs/:id/rows", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      const enriched = req.query.enriched === "true";
      const rows = enriched
        ? await storage.getTariffRateRowsEnriched(version.id)
        : await storage.getTariffRateRowsByVersion(version.id);
      res.json(rows);
    } catch (error) {
      console.error("Error fetching tariff rows:", error);
      res.status(500).json({ message: "Failed to fetch tariff rows" });
    }
  });

  app.get("/api/tariffs/:id/export", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      const rows = await storage.getTariffRateRowsEnriched(version.id);
      const csv = rowsToCsv(rows);
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${version.label.replace(/[^a-z0-9]/gi, "-")}-tariff.csv"`);
      res.send(csv);
    } catch (error) {
      console.error("Error exporting tariff:", error);
      res.status(500).json({ message: "Failed to export tariff" });
    }
  });

  app.patch("/api/tariffs/rows/:rowId", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const row = await storage.getTariffRateRow(req.params.rowId);
      if (!row || row.officeId !== officeId) {
        return res.status(404).json({ message: "Row not found" });
      }
      const body = req.body || {};
      const customerPrice = calculateCustomerPrice({
        tariffAmount: body.tariffAmount ?? row.tariffAmount,
        fixedMargin: body.fixedMargin ?? row.fixedMargin,
        percentageMargin: body.percentageMargin ?? row.percentageMargin,
        affiliateMargin: body.affiliateMargin ?? row.affiliateMargin,
        offerDiscount: body.offerDiscount ?? row.offerDiscount,
        fuelCharge: body.fuelCharge ?? row.fuelCharge,
        handlingCharge: body.handlingCharge ?? row.handlingCharge,
        insuranceCharge: body.insuranceCharge ?? row.insuranceCharge,
        remoteAreaCharge: body.remoteAreaCharge ?? row.remoteAreaCharge,
        gst: body.gst ?? row.gst,
      });
      const updated = await storage.updateTariffRateRow(row.id, {
        ...body,
        customerPrice: String(customerPrice),
        updatedBy: req.user.id,
      });
      res.json(updated);
    } catch (error) {
      console.error("Error updating tariff row:", error);
      res.status(500).json({ message: "Failed to update row" });
    }
  });

  app.post("/api/tariffs/:id/rows/bulk", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      const result = await storage.bulkSaveTariffRows(version.id, officeId, rows, req.user.id);
      res.json(result);
    } catch (error) {
      console.error("Error bulk saving rows:", error);
      res.status(500).json({ message: "Failed to save rows" });
    }
  });

  app.post("/api/tariffs/:id/rows/delete", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const deleted = await storage.deleteTariffRateRows(ids);
      const count = (await storage.getTariffRateRowsByVersion(version.id)).length;
      await storage.updateTariffVersion(version.id, { rowCount: count });
      res.json({ deleted });
    } catch (error) {
      console.error("Error deleting rows:", error);
      res.status(500).json({ message: "Failed to delete rows" });
    }
  });

  app.post("/api/tariffs/preview", isAuthenticated, optionalTariffUpload, async (req: any, res) => {
    try {
      const fileInfo = readTariffFileBuffer(req);
      if (!fileInfo) {
        return res.status(400).json({
          message: "No file uploaded. Send a spreadsheet file or JSON with fileName and fileData (base64).",
        });
      }

      const body = readTariffUploadMeta(req);
      const metaResult = tariffUploadSchema.safeParse(body);
      if (!metaResult.success) {
        const first = metaResult.error.errors[0];
        return res.status(400).json({
          message: first?.message || "Invalid upload metadata",
          errors: metaResult.error.errors,
          hint: !body.label?.trim()
            ? "Tariff cycle name was not received. Refresh the page and try again."
            : undefined,
        });
      }
      const meta = metaResult.data;

      const officeId = await getOrCreateOffice(req.user.id);
      let partners = await storage.getPartnersByOffice(officeId);
      const defaultPartner = meta.courierPartnerId
        ? partners.find((p) => p.id === meta.courierPartnerId)
        : undefined;

      let parsed;
      let source: "image" | "sheet" = "sheet";
      try {
        const result = await parseTariffUploadBuffer(
          fileInfo.buffer,
          fileInfo.fileName,
          defaultPartner?.code,
          fileInfo.extraFiles,
        );
        parsed = result.rows;
        source = result.source;
      } catch (parseErr) {
        const detail = parseErr instanceof Error ? parseErr.message : "Could not read file";
        return res.status(400).json({
          message: `Could not read file: ${detail}`,
        });
      }

      if (parsed.length === 0) {
        return res.status(400).json({
          message:
            source === "image"
              ? "No rates could be read from the photo. Use a clearer shot of the full rate card, set a default partner, or upload CSV/Excel."
              : "No valid rows found. Ensure columns include partner_code (or set default partner), service_type, weight range, and tariff_amount / partner_rate.",
        });
      }

      const ensured = await ensurePartnersForImport(officeId, parsed, partners);
      partners = ensured.partners;

      let existingRows: Awaited<ReturnType<typeof storage.getTariffRateRowsByVersion>> = [];
      if (meta.compareVersionId) {
        const v = await storage.getTariffVersion(meta.compareVersionId);
        if (v && v.officeId === officeId) {
          existingRows = await storage.getTariffRateRowsByVersion(meta.compareVersionId);
        }
      }

      const { rows, errors } = parsedRowsToInsert(
        parsed,
        partners,
        "preview",
        officeId,
        meta.courierPartnerId,
      );
      if (rows.length === 0) {
        return res.status(400).json({
          message: "No rows could be imported. Partner codes in the file must match your Courier Partners.",
          parseErrors: errors.slice(0, 50),
          partnerCodes: partners.map((p) => p.code),
        });
      }

      const preview = buildImportPreview(rows, existingRows);
      const extractedCsv = source === "image" ? parsedRowsToCsv(parsed) : undefined;
      const extractedName = path
        .basename(fileInfo.fileName, path.extname(fileInfo.fileName) || "")
        .replace(/[^\w.-]+/g, "-") || "tariff";
      res.json({
        preview: preview.rows.slice(0, 500).map(({ data: _data, ...rest }) => rest),
        summary: preview.summary,
        totalRows: rows.length,
        parseErrors: errors,
        parsedRows: rows.slice(0, 100),
        createdPartners: ensured.createdCodes,
        source,
        extracted: extractedCsv
          ? {
              fileName: `${extractedName}-from-photo.csv`,
              fileData: Buffer.from(extractedCsv, "utf8").toString("base64"),
            }
          : undefined,
      });
    } catch (error) {
      console.error("Error previewing tariff:", error);
      const detail = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({
        message: `Failed to preview import: ${detail}`,
        detail,
      });
    }
  });

  app.post("/api/tariffs/compare", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const { versionAId, versionBId } = req.body || {};
      if (!versionAId || !versionBId) {
        return res.status(400).json({ message: "versionAId and versionBId required" });
      }
      const [a, b] = await Promise.all([
        storage.getTariffVersion(versionAId),
        storage.getTariffVersion(versionBId),
      ]);
      if (!a || !b || a.officeId !== officeId || b.officeId !== officeId) {
        return res.status(404).json({ message: "Version not found" });
      }
      const comparison = await storage.compareTariffVersions(versionAId, versionBId);
      res.json({ comparison, versionA: a, versionB: b });
    } catch (error) {
      console.error("Error comparing versions:", error);
      res.status(500).json({ message: "Failed to compare versions" });
    }
  });

  app.post("/api/tariffs/:id/archive", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const archived = await storage.archiveTariffVersion(req.params.id, officeId);
      if (!archived) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      res.json(archived);
    } catch (error) {
      console.error("Error archiving tariff:", error);
      res.status(500).json({ message: "Failed to archive tariff" });
    }
  });

  app.post("/api/tariffs/:id/restore", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      const restored = await storage.updateTariffVersion(version.id, { status: "draft" });
      res.json(restored);
    } catch (error) {
      console.error("Error restoring tariff:", error);
      res.status(500).json({ message: "Failed to restore tariff" });
    }
  });

  app.post("/api/tariffs/upload", isAuthenticated, optionalTariffUpload, async (req: any, res) => {
    try {
      const fileInfo = readTariffFileBuffer(req);
      if (!fileInfo) {
        return res.status(400).json({
          message: "No file uploaded. Send a spreadsheet file or JSON with fileName and fileData (base64).",
        });
      }

      const officeId = await getOrCreateOffice(req.user.id);
      const metaResult = tariffUploadSchema.safeParse(readTariffUploadMeta(req));
      if (!metaResult.success) {
        const first = metaResult.error.errors[0];
        return res.status(400).json({
          message: first?.message || "Invalid upload metadata",
          errors: metaResult.error.errors,
        });
      }
      const meta = metaResult.data;
      let partners = await storage.getPartnersByOffice(officeId);
      const defaultPartner = meta.courierPartnerId
        ? partners.find((p) => p.id === meta.courierPartnerId)
        : undefined;

      let parsed;
      let source: "image" | "sheet" = "sheet";
      try {
        const result = await parseTariffUploadBuffer(
          fileInfo.buffer,
          fileInfo.fileName,
          defaultPartner?.code,
          fileInfo.extraFiles,
        );
        parsed = result.rows;
        source = result.source;
      } catch (parseErr) {
        const detail = parseErr instanceof Error ? parseErr.message : "Could not read file";
        return res.status(400).json({
          message: `Could not read file: ${detail}`,
        });
      }

      if (parsed.length === 0) {
        return res.status(400).json({
          message:
            source === "image"
              ? "No rates could be read from the photo. Use a clearer shot of the full rate card, set a default partner, or upload CSV/Excel."
              : "No valid tariff rows found. Use the CSV template with partner_code, service_type, weight range, and tariff_amount columns.",
        });
      }

      const ensured = await ensurePartnersForImport(officeId, parsed, partners);
      partners = ensured.partners;

      const validFrom = meta.validFrom ? new Date(meta.validFrom) : new Date();
      const validTo = meta.validTo ? new Date(meta.validTo) : new Date(validFrom.getTime() + 15 * 24 * 60 * 60 * 1000);
      const storedOriginalName =
        source === "image"
          ? `${path.basename(fileInfo.fileName, path.extname(fileInfo.fileName) || "") || "tariff"}-from-photo.csv`
          : fileInfo.fileName;
      const storedFilename = persistUploadedFile({
        buffer: source === "image" ? Buffer.from(parsedRowsToCsv(parsed), "utf8") : fileInfo.buffer,
        originalname: storedOriginalName,
      } as Express.Multer.File);

      const version = await storage.createTariffVersion({
        officeId,
        courierPartnerId: meta.courierPartnerId || null,
        label: meta.label,
        fileName: storedOriginalName,
        fileUrl: `/objects/${storedFilename}`,
        validFrom,
        validTo,
        status: meta.activate === "true" ? "active" : "draft",
        rowCount: 0,
        uploadedBy: null,
      });

      const { rows, errors } = parsedRowsToInsert(
        parsed,
        partners,
        version.id,
        officeId,
        meta.courierPartnerId,
      );

      if (rows.length === 0) {
        return res.status(400).json({
          message: "No rows could be imported. Partner codes in the file must match your Courier Partners.",
          parseErrors: errors.slice(0, 50),
          partnerCodes: partners.map((p) => p.code),
        });
      }

      const inserted = await storage.insertTariffRateRows(rows);
      await storage.updateTariffVersion(version.id, { rowCount: inserted });

      if (meta.activate === "true") {
        await storage.activateTariffVersion(version.id, officeId);
      }

      res.json({
        version: { ...version, rowCount: inserted },
        imported: inserted,
        parseErrors: errors,
        createdPartners: ensured.createdCodes,
      });
    } catch (error) {
      console.error("Error uploading tariff:", error);
      const detail = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({
        message: `Failed to upload tariff: ${detail}`,
        detail,
      });
    }
  });

  app.post("/api/tariffs/:id/activate", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const activated = await storage.activateTariffVersion(req.params.id, officeId);
      if (!activated) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      res.json(activated);
    } catch (error) {
      console.error("Error activating tariff:", error);
      res.status(500).json({ message: "Failed to activate tariff" });
    }
  });

  app.delete("/api/tariffs/:id", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const version = await storage.getTariffVersion(req.params.id);
      if (!version || version.officeId !== officeId) {
        return res.status(404).json({ message: "Tariff not found" });
      }
      await storage.deleteTariffVersion(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting tariff:", error);
      res.status(500).json({ message: "Failed to delete tariff" });
    }
  });

  app.post("/api/pricing/quote", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const data = pricingQuoteSchema.parse(req.body);

      const baseInput = {
        serviceType: data.serviceType,
        shipmentType: data.shipmentType,
        packageType: data.packageType,
        originCountry: data.originCountry,
        destinationCountry: data.destinationCountry,
        senderPincode: data.senderPincode,
        receiverPincode: data.receiverPincode,
        insurance: data.insurance,
        declaredValue:
          data.declaredValue != null
            ? parseFloat(String(data.declaredValue))
            : undefined,
        weightRoundOff: data.weightRoundOff,
        weight: parseFloat(String(data.weight)) || 0,
        length: data.length != null ? parseFloat(String(data.length)) : undefined,
        width: data.width != null ? parseFloat(String(data.width)) : undefined,
        height: data.height != null ? parseFloat(String(data.height)) : undefined,
      };

      if (data.courierPartnerId) {
        const quote = await storage.quotePrice(officeId, {
          ...baseInput,
          courierPartnerId: data.courierPartnerId,
        });
        if (!quote) {
          return res.status(404).json({ message: "Partner not found" });
        }
        const partner = await storage.getPartner(data.courierPartnerId);
        return res.json({
          quotes: [
            {
              ...quote,
              partnerName: partner?.name || "Courier",
              partnerCode: partner?.code || "",
            },
          ],
        });
      }

      const quotes = await storage.quoteAllPartners(officeId, baseInput);
      res.json({ quotes });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error quoting price:", error);
      res.status(500).json({ message: "Failed to quote price" });
    }
  });

  // Shipment routes
  app.get("/api/shipments/search", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const q = String(req.query.q || "").trim();
      if (q.length < 2) return res.json([]);
      const [foundShipments, foundRequests] = await Promise.all([
        storage.searchShipments(scope.officeId, q, scope.branchId),
        storage.searchBookingRequests(scope.officeId, q, scope.branchId),
      ]);
      res.json(buildHubSearchHits(foundShipments, foundRequests));
    } catch (error) {
      console.error("Error searching shipments:", error);
      res.status(500).json({ message: "Failed to search bookings" });
    }
  });

  app.get("/api/shipments", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const shipments = await storage.getShipmentsByOffice(scope.officeId, scope.branchId);
      res.json(shipments);
    } catch (error) {
      console.error("Error fetching shipments:", error);
      res.status(500).json({ message: "Failed to fetch shipments" });
    }
  });

  app.post("/api/shipments/pull-from-partners", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const days = Number(req.body?.days);
      const summary = await pullPartnerShipmentsIntoHub({
        officeId: scope.officeId,
        branchId: scope.branchId,
        days: Number.isFinite(days) && days > 0 ? days : 365,
      });
      res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not pull partner shipments";
      console.error("Partner shipment pull error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/shipments/:id", isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const scope = await resolveHubDataScope(req);

      const shipment = await storage.getShipment(id);
      if (!shipment || shipment.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, shipment.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      res.json(shipment);
    } catch (error) {
      console.error("Error fetching shipment:", error);
      res.status(500).json({ message: "Failed to fetch shipment" });
    }
  });

  // Shipment-booked WhatsApp (sender + receiver): log and staff resend / dry-run test.
  app.get("/api/shipments/:id/whatsapp-notifications", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, shipment.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      res.json(await getShipmentWhatsAppLog(shipment.id));
    } catch (error) {
      console.error("Error fetching shipment WhatsApp log:", error);
      res.status(500).json({ message: "Failed to fetch WhatsApp log" });
    }
  });

  // WhatsApp status for a page of shipments (Shipments list icons). ?ids=a,b,c (max 200).
  app.get("/api/shipment-whatsapp-status", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const ids = String(req.query.ids || "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 200);
      res.json(await getShipmentWhatsAppStatusMap(scope.officeId, ids));
    } catch (error) {
      console.error("Error fetching shipment WhatsApp status:", error);
      res.status(500).json({ message: "Failed to fetch WhatsApp status" });
    }
  });

  // The invoice PDF that the shipment-booked WhatsApp attaches (server-generated).
  app.get("/api/shipments/:id/invoice.pdf", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, shipment.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const [office] = await db.select().from(offices).where(eq(offices.id, shipment.officeId)).limit(1);
      if (!office) return res.status(404).json({ message: "Office not found" });
      const pdf = buildShipmentInvoicePdf(shipment, office);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${invoiceFileName(shipment)}"`);
      res.send(pdf);
    } catch (error) {
      console.error("Error building invoice PDF:", error);
      res.status(500).json({ message: "Failed to build invoice PDF" });
    }
  });

  app.post("/api/shipments/:id/whatsapp-notify", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, shipment.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const dryRun = req.body?.dryRun === true;
      // Resend by default; pass {"force": false} to only fill in recipients never notified.
      const force = req.body?.force !== false;
      const roles = Array.isArray(req.body?.roles)
        ? (req.body.roles as unknown[]).filter((r): r is "sender" | "receiver" => r === "sender" || r === "receiver")
        : undefined;
      const result = await notifyShipmentCreatedWhatsApp(shipment.id, {
        trigger: dryRun ? "staff_test" : "staff_send",
        force,
        dryRun,
        ignoreAge: true,
        roles,
      });
      res.json(result);
    } catch (error) {
      console.error("Error sending shipment WhatsApp:", error);
      res.status(500).json({ message: "Failed to send WhatsApp notification" });
    }
  });

  app.post("/api/shipments/next-booking-number", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const courierPartnerId = String(req.body?.courierPartnerId || "");
      const partner = courierPartnerId ? await storage.getPartner(courierPartnerId) : undefined;
      if (!partner || partner.officeId !== officeId) {
        return res.status(400).json({ message: "Select a courier partner first" });
      }
      const bookingNumber = await storage.allocateBookingNumber({
        channel: parseBookingChannel(req.body?.bookingChannel) || "SR",
        shipmentType: req.body?.shipmentType === "international" ? "international" : "domestic",
        partnerCode: partner.code,
        partnerName: partner.name,
      });
      res.json({ bookingNumber });
    } catch (error) {
      console.error("Error allocating booking ID:", error);
      res.status(500).json({ message: "Failed to allocate booking ID" });
    }
  });

  app.post("/api/shipments", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);

      const validated = shipmentCreateSchema.parse(req.body);

      // Verify courierPartnerId belongs to this office
      const partner = await storage.getPartner(validated.courierPartnerId);
      if (!partner || partner.officeId !== officeId) {
        return res.status(400).json({ message: "Invalid courier partner" });
      }

      // Verify customerId belongs to this office (if provided)
      if (validated.customerId) {
        const customer = await storage.getCustomer(validated.customerId);
        if (!customer || customer.officeId !== officeId) {
          return res.status(400).json({ message: "Invalid customer" });
        }
      }

      const {
        paymentMode,
        bookingRequestId,
        xgooOrderId: bodyXgooOrderId,
        bookingNumber: bodyBookingNumber,
        bookingChannel: bodyBookingChannel,
        branchId: bodyBranchId,
        ...shipmentFields
      } = validated;
      const weights = packageWeightSummary({
        actualKg: parseNum(shipmentFields.weight),
        length: parseNum(shipmentFields.length),
        width: parseNum(shipmentFields.width),
        height: parseNum(shipmentFields.height),
      });
      const productRows = filledProducts(shipmentFields.products);
      const isInternational = shipmentFields.shipmentType === "international";

      const linkedBooking = bookingRequestId
        ? await storage.getBookingRequest(bookingRequestId)
        : undefined;
      const bookingChannel =
        parseBookingChannel(bodyBookingChannel) ||
        bookingChannelFromSource(linkedBooking?.source) ||
        "SR";
      const hubScope = isSuperAdmin(req)
        ? { officeId, branchId: undefined as string | null | undefined }
        : { officeId, branchId: (req.staffMember?.branchId as string | null | undefined) || null };
      if (!isSuperAdmin(req) && !hubScope.branchId) {
        return res.status(403).json({ message: "This Hub account is not assigned to a store." });
      }
      let branchId = isSuperAdmin(req)
        ? bodyBranchId || linkedBooking?.branchId || null
        : hubScope.branchId;
      if (branchId) {
        const store = await storage.getBranch(branchId);
        if (!store || store.officeId !== officeId) {
          return res.status(400).json({ message: "Invalid store" });
        }
      }
      const shipment = await storage.createShipment({
        ...shipmentFields,
        officeId,
        branchId,
        customerId: validated.customerId || null,
        xgooOrderId: linkedBooking?.xgooOrderId || bodyXgooOrderId || null,
        destinationCountry: isInternational ? blankToNull(shipmentFields.destinationCountry) : null,
        pickupLocationName: blankToNull(shipmentFields.pickupLocationName),
        channelOrderId: blankToNull(shipmentFields.channelOrderId),
        orderDate: blankToNull(shipmentFields.orderDate),
        senderEmail: blankToNull(shipmentFields.senderEmail),
        senderAlternatePhone: blankToNull(shipmentFields.senderAlternatePhone),
        senderAddressLine2: blankToNull(shipmentFields.senderAddressLine2),
        senderLandmark: blankToNull(shipmentFields.senderLandmark),
        senderCountry: blankToNull(shipmentFields.senderCountry) || (isInternational ? "India" : "India"),
        receiverEmail: blankToNull(shipmentFields.receiverEmail),
        receiverAlternatePhone: blankToNull(shipmentFields.receiverAlternatePhone),
        receiverAddressLine2: blankToNull(shipmentFields.receiverAddressLine2),
        receiverLandmark: blankToNull(shipmentFields.receiverLandmark),
        receiverCountry: blankToNull(shipmentFields.receiverCountry) || (isInternational ? blankToNull(shipmentFields.destinationCountry) : "India"),
        volumetricWeight: shipmentFields.volumetricWeight || String(weights.volumetricWeight),
        chargeableWeight: shipmentFields.chargeableWeight || String(weights.applicableWeight),
        products: productRows.length > 0 ? productRows : null,
        collectableAmount: shipmentFields.orderPaymentType === "cod" ? blankToNull(shipmentFields.collectableAmount) : null,
        shippingCharges: blankToNull(shipmentFields.shippingCharges),
        giftwrapCharges: blankToNull(shipmentFields.giftwrapCharges),
        transactionCharges: blankToNull(shipmentFields.transactionCharges),
        resellerName: blankToNull(shipmentFields.resellerName),
        partnerProduct: blankToNull(shipmentFields.partnerProduct),
        partnerVendor: blankToNull(shipmentFields.partnerVendor),
        partnerService: blankToNull(shipmentFields.partnerService),
        originCode: blankToNull(shipmentFields.originCode),
        destinationCode: blankToNull(shipmentFields.destinationCode),
        senderContactName: blankToNull(shipmentFields.senderContactName),
        receiverContactName: blankToNull(shipmentFields.receiverContactName),
        customsDocumentType: isInternational ? shipmentFields.customsDocumentType || "csb5" : null,
        incoTerms: isInternational ? blankToNull(shipmentFields.incoTerms) : null,
        invoiceNumber: blankToNull(shipmentFields.invoiceNumber),
        invoiceDate: blankToNull(shipmentFields.invoiceDate),
        currency: blankToNull(shipmentFields.currency) || (isInternational ? "INR" : "INR"),
        gstin: blankToNull(shipmentFields.gstin),
        iec: isInternational ? blankToNull(shipmentFields.iec) : null,
        ioss: isInternational ? blankToNull(shipmentFields.ioss) : null,
        eori: isInternational ? blankToNull(shipmentFields.eori) : null,
        shipmentPurpose: isInternational ? blankToNull(shipmentFields.shipmentPurpose) : null,
      }, bodyBookingNumber, bookingChannel);

      // Create payment record
      if (validated.paymentMode !== "credit") {
        await storage.createPayment({
          shipmentId: shipment.id,
          amount: shipment.totalAmount,
          paymentMode: validated.paymentMode,
          paymentStatus: "completed",
          paidAt: new Date(),
        });
      } else {
        await storage.createPayment({
          shipmentId: shipment.id,
          amount: shipment.totalAmount,
          paymentMode: "credit",
          paymentStatus: "pending",
        });
      }

      if (bookingRequestId) {
        const bookingRequest = linkedBooking;
        if (bookingRequest && bookingRequest.officeId === officeId) {
          await storage.updateBookingRequestStatus(
            bookingRequestId,
            "converted",
            shipment.id,
          );
          triggerCustomerNotification(
            bookingRequest.customerUserId,
            "Shipment created",
            `Your booking is confirmed as shipment ${shipment.bookingNumber}.`,
            "shipment_created",
            {
              shipmentId: shipment.id,
              bookingRequestId: bookingRequest.id,
              bookingNumber: shipment.bookingNumber,
            },
          );
        }
      }

      const partnerAwb = (shipment.awbNumber || "").trim();
      if (partnerAwb) {
        void notifyAwbCreated(shipment).catch((error) => {
          console.error("[WhatsApp AWB] Failed after Hub booking", error);
        });
      }

      // Persist From (shipper) and To (consignee) as separate customers for later tracking.
      // XGoo is the courier service provider — not the sender.
      const withParties = await storage.linkShipmentPartyCustomers(
        shipment.id,
        officeId,
        branchId,
        {
          shipper: {
            name: shipment.senderName,
            phone: shipment.senderPhone,
            email: shipment.senderEmail,
            address: shipment.senderAddress,
            city: shipment.senderCity,
            state: shipment.senderState,
            pincode: shipment.senderPincode,
            gstNumber: shipment.gstin,
          },
          consignee: {
            name: shipment.receiverName,
            phone: shipment.receiverPhone,
            email: shipment.receiverEmail,
            address: shipment.receiverAddress,
            city: shipment.receiverCity,
            state: shipment.receiverState,
            pincode: shipment.receiverPincode,
          },
        },
      ).catch((error) => {
        console.warn("[shipments] could not link party customers", error);
        return null;
      });

      res.json(withParties ?? shipment);
    } catch (error) {
      if (error instanceof z.ZodError) {
        const parseErrors = error.errors.map((issue) => {
          const path = issue.path.length ? issue.path.join(".") : "body";
          return `${path}: ${issue.message}`;
        });
        console.warn("[shipments] create validation failed", parseErrors);
        return res.status(400).json({
          message: parseErrors[0] ? `Validation error — ${parseErrors[0]}` : "Validation error",
          errors: error.errors,
          parseErrors,
        });
      }
      console.error("Error creating shipment:", error);
      res.status(500).json({ message: "Failed to create shipment" });
    }
  });

  app.patch("/api/shipments/:id/status", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      // Verify ownership
      const existing = await storage.getShipment(id);
      const storeScope = await resolveHubDataScope(req);
      if (!existing || existing.officeId !== officeId || !hubCanAccessStoreRecord(storeScope, existing.branchId)) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = statusUpdateSchema.parse(req.body);
      const shipment = await storage.updateShipmentStatus(id, validated.status);
      if (!shipment) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      if (existing.status !== validated.status) {
        const bookingRequest = await storage.getBookingRequestByShipmentId(id);
        const statusLabel = validated.status
          .replace(/_/g, " ")
          .replace(/\b\w/g, (letter) => letter.toUpperCase());
        triggerCustomerNotification(
          bookingRequest?.customerUserId,
          "Shipment status updated",
          `${shipment.bookingNumber} is now ${statusLabel}.`,
          "shipment_status",
          {
            shipmentId: shipment.id,
            bookingRequestId: bookingRequest?.id || null,
            status: validated.status,
          },
        );
        void notifyShipmentStatusUpdated(shipment).catch((error) => {
          console.error("[shipment notify] Status WhatsApp/email failed", error);
        });
      }
      res.json(shipment);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating shipment status:", error);
      res.status(500).json({ message: "Failed to update status" });
    }
  });

  // Set or clear shipper (From) or consignee (To) customer. Address fields on the shipment stay as-is.
  app.patch("/api/shipments/:id/customer", isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const scope = await resolveHubDataScope(req);
      const existing = await storage.getShipment(id);
      if (!existing || existing.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, existing.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      const body = shipmentCustomerSchema.parse(req.body);
      let customerId: string | null = null;

      if (body.customerId) {
        const customer = await storage.getCustomer(body.customerId);
        if (!customer || customer.officeId !== scope.officeId) {
          return res.status(400).json({ message: "Customer not found" });
        }
        customerId = customer.id;
      } else if (body.customer) {
        const input = body.customer;
        const phone = input.phone.replace(/\D/g, "").slice(-10);
        if (phone.length !== 10) {
          return res.status(400).json({ message: "Enter a 10-digit phone number" });
        }
        const gstNumber = input.gstNumber?.trim().toUpperCase() || null;
        const match = await storage.findOfficeCustomerByPhone(scope.officeId, scope.branchId, phone);
        if (match) {
          // Reuse the existing record. Only fill gaps; never overwrite saved details.
          const patch: Record<string, string> = {};
          if (input.customerType === "business" && match.customerType !== "business") patch.customerType = "business";
          if (gstNumber && !match.gstNumber) patch.gstNumber = gstNumber;
          if (input.email?.trim() && !match.email) patch.email = input.email.trim();
          if (input.address?.trim() && !match.address) patch.address = input.address.trim();
          if (input.city?.trim() && !match.city) patch.city = input.city.trim();
          if (input.state?.trim() && !match.state) patch.state = input.state.trim();
          if (input.pincode?.trim() && !match.pincode) patch.pincode = input.pincode.trim();
          const updated = Object.keys(patch).length ? await storage.updateCustomer(match.id, patch) : match;
          customerId = (updated ?? match).id;
        } else {
          const created = await storage.createCustomer({
            officeId: scope.officeId,
            ...(scope.branchId ? { branchId: scope.branchId } : {}),
            name: input.name.trim(),
            phone,
            email: input.email?.trim() || null,
            gstNumber,
            address: input.address?.trim() || null,
            city: input.city?.trim() || null,
            state: input.state?.trim() || null,
            pincode: input.pincode?.trim() || null,
            customerType: input.customerType,
            paymentType: "prepaid",
            leadFrom: "shipment",
          });
          customerId = created.id;
        }
      }

      const updated =
        body.role === "consignee"
          ? await storage.setShipmentReceiverCustomer(id, customerId)
          : await storage.setShipmentBookedByCustomer(id, customerId);
      if (!updated) return res.status(404).json({ message: "Shipment not found" });
      const full = await storage.getShipment(id);
      res.json(full ?? updated);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error setting shipment customer:", error);
      res.status(500).json({ message: "Failed to update customer" });
    }
  });

  app.get("/api/shipments/:id/partner-payload", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const shipment = await storage.getShipment(id);
      const storeScope = await resolveHubDataScope(req);
      if (!shipment || shipment.officeId !== officeId || !hubCanAccessStoreRecord(storeScope, shipment.branchId)) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      let partner = shipment.courierPartner ?? undefined;
      if (shipment.courierPartnerId) {
        const freshPartner = await storage.getPartner(shipment.courierPartnerId);
        if (freshPartner) partner = freshPartner;
      }

      const payload = buildPartnerSyncPayload(shipment, partner);
      res.json(payload);
    } catch (error) {
      console.error("Error building partner payload:", error);
      res.status(500).json({ message: "Failed to build partner payload" });
    }
  });

  app.patch("/api/shipments/:id/partner-sync", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const existing = await storage.getShipment(id);
      const storeScope = await resolveHubDataScope(req);
      if (!existing || existing.officeId !== officeId || !hubCanAccessStoreRecord(storeScope, existing.branchId)) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = partnerSyncUpdateSchema.parse(req.body);

      let awbNumber = validated.awbNumber;
      const externalAwb = validated.externalAwb;

      if (validated.copyExternalToAwb !== false && externalAwb?.trim()) {
        if (!awbNumber?.trim() && !existing.awbNumber?.trim()) {
          awbNumber = externalAwb.trim();
        }
      }

      let partnerSyncedAt: Date | null | undefined;
      if (validated.partnerSyncStatus === "synced") {
        partnerSyncedAt = new Date();
      } else if (validated.partnerSyncStatus !== undefined) {
        partnerSyncedAt = null;
      }

      const shipment = await storage.updateShipmentPartnerSync(id, {
        partnerSyncStatus: validated.partnerSyncStatus,
        externalAwb: externalAwb !== undefined ? externalAwb : undefined,
        awbNumber: awbNumber !== undefined ? awbNumber : undefined,
        partnerSyncError: validated.partnerSyncError,
        partnerSyncedAt,
      });

      if (!shipment) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      const hadAwb = Boolean((existing.awbNumber || existing.externalAwb || "").trim());
      const newAwb = (shipment.awbNumber || shipment.externalAwb || "").trim();
      if (!hadAwb && newAwb) {
        void notifyAwbCreated(shipment).catch((error) => {
          console.error("[WhatsApp AWB] Failed after partner sync", error);
        });
      }

      const withRelations = await storage.getShipment(id);
      res.json(withRelations ?? shipment);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating partner sync:", error);
      res.status(500).json({ message: "Failed to update partner sync" });
    }
  });

  app.get("/api/integrations/delhivery/status", isAuthenticated, async (_req: any, res) => {
    const express = delhiveryConfigPublicStatus();
    const b2b = delhiveryB2bConfigPublicStatus();
    let clients: Awaited<ReturnType<typeof listDelhiveryClientMappings>> = [];
    try {
      clients = await listDelhiveryClientMappings();
    } catch {
      clients = [];
    }
    res.json({
      ...express,
      b2bConfigured: b2b.configured,
      b2bBaseUrl: b2b.baseUrl,
      clients,
    });
  });

  app.get("/api/integrations/delhivery/clients", isAuthenticated, async (_req: any, res) => {
    try {
      const clients = await listDelhiveryClientMappings({ force: true });
      res.json({ clients });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load Delhivery clients";
      console.error("Delhivery clients error:", error);
      res.status(502).json({ message, clients: [] });
    }
  });

  app.get("/api/integrations/delhivery/pickup-locations", isAuthenticated, async (req: any, res) => {
    try {
      const mode = String(req.query.mode || "").toLowerCase();
      const hq =
        String(req.query.hqClientId || "").trim() ||
        (mode === "b2b" ? await resolveDelhiveryHqClientId("b2b") : null);
      const result = await listDelhiveryPickupLocations({
        hqClientId: hq,
        bypassCache: Boolean(hq),
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load Delhivery pickup locations";
      console.error("Delhivery pickup locations error:", error);
      res.status(502).json({ message, locations: [], source: "env" });
    }
  });

  app.get("/api/integrations/delhivery/serviceability", isAuthenticated, async (req: any, res) => {
    try {
      const pincode = String(req.query.pincode || req.query.pin || "").replace(/\D/g, "").slice(0, 6);
      if (!/^\d{6}$/.test(pincode)) {
        return res.status(400).json({
          serviceable: false,
          prepaid: false,
          cod: false,
          city: null,
          state: null,
          hub: null,
          message: "Enter a 6-digit destination pincode.",
        });
      }
      const config = getDelhiveryConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "Delhivery API is not configured on the server." });
      }
      const payment = String(req.query.payment || "prepaid").toLowerCase() === "cod" ? "cod" : "prepaid";
      const info = await checkDelhiveryPincode(config, pincode, payment);
      res.json(info);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Delhivery serviceability check failed";
      console.error("Delhivery serviceability error:", error);
      res.status(502).json({ serviceable: false, message });
    }
  });

  app.get("/api/integrations/world-first/status", isAuthenticated, async (_req: any, res) => {
    try {
      await ensureWorldFirstShipmentColumns();
    } catch (error) {
      console.error("World First column ensure failed:", error);
    }
    res.json(worldFirstConfigPublicStatus());
  });

  app.get("/api/integrations/erp-courier/status", isAuthenticated, async (_req: any, res) => {
    res.json(erpCourierPublicStatus());
  });

  app.get("/api/shipments/:id/world-first-track", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      if (!partner || !isWorldFirstPartner(partner.code, partner.name)) {
        return res.status(400).json({ message: "This shipment is not assigned to World First" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "Book on World First first, then track with the AWB." });
      }
      const config = getWorldFirstConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const tracking = await trackWorldFirstShipment(config, waybill);
      res.json(tracking);
    } catch (error) {
      const message = error instanceof Error ? error.message : "World First tracking failed";
      console.error("World First tracking error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/shipments/:id/world-first-label", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      if (!partner || !isWorldFirstPartner(partner.code, partner.name)) {
        return res.status(400).json({ message: "This shipment is not assigned to World First" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "Book on World First first, then print the AWB." });
      }
      const config = getWorldFirstConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const docs = await fetchWorldFirstAwbDocuments(waybill);
      const job = await storage.getLatestBookingJob(shipment.id);
      const primaryLabel = docs.vendorAwbUrl || docs.printAwbUrl || docs.labelUrl;
      if (job && primaryLabel) {
        await storage.updateBookingJob(job.id, {
          labelUrl: primaryLabel,
        });
      }
      res.json({
        awb: docs.awb,
        forwardingNo: null,
        labelUrl: docs.printAwbUrl,
        invoiceUrl: docs.invoiceUrl,
        boxLabelUrl: docs.labelUrl,
        authorityLetterUrl: docs.authorityLetterUrl,
        vendorLabelUrl: docs.vendorAwbUrl,
        vendorInvoiceUrl: docs.vendorInvoiceUrl,
        printAwbUrl: docs.printAwbUrl,
        available: docs.available,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "World First Print AWB failed";
      console.error("World First print error:", error);
      res.status(502).json({ message });
    }
  });

  /** Courier packing slip / Vendor AWB / box label for stick-on package printing. */
  app.get("/api/shipments/:id/partner-labels", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      const importSource = shipment.importSource || "hub";
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      const isDelhivery =
        importSource === "delhivery" ||
        Boolean(partner && isDelhiveryPartner(partner.code, partner.name));
      const isWorldFirst =
        importSource === "world_first" ||
        Boolean(partner && isWorldFirstPartner(partner.code, partner.name));

      if (!waybill || /^ORD-/i.test(waybill)) {
        return res.status(400).json({
          message: "No courier AWB yet — book or sync the shipment before printing a partner label.",
        });
      }

      if (isWorldFirst) {
        const config = getWorldFirstConfigFromEnv();
        if (!config) {
          return res.status(400).json({ message: "World First API is not configured on the server." });
        }
        const probeOnly = String(req.query.probe || "") === "1" || String(req.query.probe || "") === "true";
        if (probeOnly) {
          const probed = await probeWorldFirstAwbDocuments(waybill);
          return res.json({
            partner: "world_first",
            awb: probed.awb,
            forwardingNo: null,
            shippingLabelUrl: null,
            vendorLabelUrl: null,
            boxLabelUrl: null,
            invoiceUrl: null,
            authorityLetterUrl: null,
            vendorInvoiceUrl: null,
            printAwbUrl: null,
            available: probed.available,
          });
        }

        const kindRaw = String(req.query.kind || "").trim();
        const kindMap: Record<string, WorldFirstAwbDocumentId> = {
          authority: "authority",
          printAwb: "printAwb",
          shipping: "printAwb",
          box: "label",
          label: "label",
          invoice: "invoice",
          vendor: "vendorAwb",
          vendorAwb: "vendorAwb",
          vendorInvoice: "vendorInvoice",
        };
        const kind = kindMap[kindRaw];
        if (kind) {
          const one = await fetchWorldFirstAwbDocument(waybill, kind);
          if (!one.url) {
            const label = WORLD_FIRST_AWB_DOCUMENTS.find((doc) => doc.id === kind)?.label || kind;
            return res.status(404).json({
              message:
                kind === "vendorAwb" || kind === "vendorInvoice"
                  ? `No ${label} yet for ${waybill}. World First only shows this after UPS (or the vendor) issues it — same as on Xpresion.`
                  : `No ${label} is available for ${waybill} yet.`,
              available: [],
            });
          }
          const job = await storage.getLatestBookingJob(shipment.id);
          if (job && (kind === "vendorAwb" || kind === "printAwb")) {
            await storage.updateBookingJob(job.id, { labelUrl: one.url });
          }
          return res.json({
            partner: "world_first",
            awb: one.awb,
            forwardingNo: null,
            shippingLabelUrl: kind === "printAwb" ? one.url : null,
            vendorLabelUrl: kind === "vendorAwb" ? one.url : null,
            boxLabelUrl: kind === "label" ? one.url : null,
            invoiceUrl: kind === "invoice" ? one.url : null,
            authorityLetterUrl: kind === "authority" ? one.url : null,
            vendorInvoiceUrl: kind === "vendorInvoice" ? one.url : null,
            printAwbUrl: kind === "printAwb" ? one.url : null,
            available: [kind],
            openUrl: one.url,
          });
        }

        const docs = await fetchWorldFirstAwbDocuments(waybill);
        const job = await storage.getLatestBookingJob(shipment.id);
        const primaryLabel = docs.vendorAwbUrl || docs.printAwbUrl || docs.labelUrl;
        if (job && primaryLabel) {
          await storage.updateBookingJob(job.id, {
            labelUrl: primaryLabel,
          });
        }
        return res.json({
          partner: "world_first",
          awb: docs.awb,
          forwardingNo: null,
          shippingLabelUrl: docs.printAwbUrl,
          vendorLabelUrl: docs.vendorAwbUrl,
          boxLabelUrl: docs.labelUrl,
          invoiceUrl: docs.invoiceUrl,
          authorityLetterUrl: docs.authorityLetterUrl,
          vendorInvoiceUrl: docs.vendorInvoiceUrl,
          printAwbUrl: docs.printAwbUrl,
          available: docs.available,
        });
      }

      if (isDelhivery) {
        if (isDelhiveryB2bShipment(shipment)) {
          const b2b = getDelhiveryB2bConfigFromEnv();
          if (!b2b) {
            return res.status(400).json({
              message:
                "Delhivery B2B API is not configured. Add DELHIVERY_B2B_API_TOKEN, then restart the server.",
            });
          }
          const packingSlipUrl = await fetchDelhiveryB2bLabelUrl(b2b, waybill);
          if (!packingSlipUrl) {
            return res.status(502).json({
              message: "Delhivery did not return a B2B shipping label for this LRN yet.",
            });
          }
          const job = await storage.getLatestBookingJob(shipment.id);
          if (job) {
            try {
              await storage.updateBookingJob(job.id, { labelUrl: packingSlipUrl });
            } catch (persistError) {
              console.warn("[partner-labels] could not cache Delhivery B2B labelUrl", persistError);
            }
          }
          return res.json({
            partner: "delhivery",
            awb: waybill,
            forwardingNo: null,
            shippingLabelUrl: packingSlipUrl,
            vendorLabelUrl: null,
            boxLabelUrl: null,
            invoiceUrl: null,
            openUrl: packingSlipUrl,
          });
        }

        const config = getDelhiveryConfigFromEnv();
        if (!config) {
          return res.status(400).json({ message: "Delhivery API is not configured on the server." });
        }
        const packingSlipUrl = await fetchDelhiveryPackingSlipUrl(config, waybill);
        if (!packingSlipUrl) {
          return res.status(502).json({
            message: "Delhivery did not return a packing slip for this AWB yet.",
          });
        }
        const job = await storage.getLatestBookingJob(shipment.id);
        if (job) {
          try {
            await storage.updateBookingJob(job.id, { labelUrl: packingSlipUrl });
          } catch (persistError) {
            // Pre-signed S3 URLs are long; never block opening the label on persist failure.
            console.warn("[partner-labels] could not cache Delhivery labelUrl", persistError);
          }
        }
        return res.json({
          partner: "delhivery",
          awb: waybill,
          forwardingNo: null,
          shippingLabelUrl: packingSlipUrl,
          vendorLabelUrl: null,
          boxLabelUrl: null,
          invoiceUrl: null,
          openUrl: packingSlipUrl,
        });
      }

      return res.status(400).json({
        message: "Partner labels are available for Delhivery and World First shipments.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not fetch partner labels";
      console.error("Partner labels error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/world-first/serviceability", isAuthenticated, async (req: any, res) => {
    try {
      const config = getWorldFirstConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const country = String(req.query.country || req.query.destination || "").trim();
      const pincode = String(req.query.pincode || req.query.pin || "").trim();
      if (!country) {
        return res.status(400).json({
          serviceable: false,
          destination: null,
          city: null,
          message: "Choose a destination country.",
        });
      }
      const dest = await checkWorldFirstDestination(config, country);
      if (!dest.ok) {
        return res.json({
          serviceable: false,
          destination: dest.label,
          city: null,
          state: null,
          message: dest.message,
        });
      }
      const countryIso = resolvePostalCountry(
        dest.code || country || dest.label,
        pincode,
      );
      let place: { city?: string; state?: string; pincode?: string } | null = null;
      if (pincode) {
        try {
          place =
            countryIso === "IN"
              ? await lookupIndianPincode(pincode)
              : countryIso
                ? await lookupInternationalPostal(countryIso, pincode)
                : null;
          if (!place && isUsPostalCode(pincode) && countryIso !== "US") {
            place = await lookupInternationalPostal("US", pincode);
          }
        } catch {
          place = null;
        }
      }
      const resolvedIso =
        place && isUsPostalCode(pincode) && (countryIso === "IN" || !countryIso) ? "US" : countryIso;
      const inferredCountry = resolvedIso
        ? findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, resolvedIso)
        : undefined;
      const destLabel =
        inferredCountry && isoCountryCode(dest.code || country) === "IN" && resolvedIso === "US"
          ? `${inferredCountry.name} (${inferredCountry.code})`
          : dest.label;
      const city = place?.city || null;
      const state = place?.state || null;
      const pinLabel = [city, state, pincode].filter(Boolean).join(", ");
      return res.json({
        serviceable: true,
        destination: destLabel,
        city,
        state,
        message: pincode
          ? pinLabel
            ? `${destLabel} · ${pinLabel}`
            : `${destLabel} · pincode ${pincode}`
          : dest.message,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "World First serviceability check failed";
      console.error("World First serviceability error:", error);
      res.status(502).json({ serviceable: false, message });
    }
  });

  app.post("/api/integrations/world-first/rate", isAuthenticated, async (req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const body = req.body || {};
      if (!String(body.destinationCountry || body.country || "").trim()) {
        return res.status(400).json({ message: "Choose a destination country for World First rates." });
      }
      const quotes = await getWorldFirstCustomerRates({
        originCity: body.originCity || body.senderCity || null,
        originCode: body.originCode || null,
        destinationCountry: String(body.destinationCountry || body.country || "").trim(),
        destinationName: body.destinationName || null,
        toPinCode: body.toPinCode || body.receiverPincode || null,
        weightKg: Number(body.weightKg ?? body.weight ?? 0),
        volumetricKg: body.volumetricKg != null ? Number(body.volumetricKg) : null,
        packageType: body.packageType === "document" ? "document" : "package",
        product: body.product || body.partnerProduct || null,
        vendor: body.vendor || body.partnerVendor || null,
        service: body.service || body.partnerService || null,
      });
      res.json({ quotes });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load World First rates.";
      console.error("World First rate compare error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/world-first/wallet", isAuthenticated, async (_req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const wallet = await getWorldFirstWallet();
      res.json(wallet);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load World First account balance.";
      console.error("World First wallet error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/world-first/pending-awb", isAuthenticated, async (req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const fromDate = String(req.query.from || formatWorldFirstDay());
      const toDate = String(req.query.to || fromDate);
      const vendorCode = String(req.query.vendor || "");
      const rows = await listWorldFirstPendingAwbs({ fromDate, toDate, vendorCode });
      res.json({ fromDate, toDate, vendorCode, rows });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load pending World First AWBs.";
      console.error("World First pending AWB error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/world-first/manifests", isAuthenticated, async (req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const fromDate = String(req.query.from || formatWorldFirstDay());
      const toDate = String(req.query.to || fromDate);
      const vendorCode = String(req.query.vendor || "");
      const data = await searchWorldFirstManifests({ fromDate, toDate, vendorCode });
      if (data.error) {
        return res.status(400).json({ message: data.error, fromDate, toDate, vendorCode, rows: [] });
      }
      res.json({ fromDate, toDate, vendorCode, rows: data.result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load World First manifests.";
      console.error("World First manifest search error:", error);
      res.status(502).json({ message });
    }
  });

  app.post("/api/integrations/world-first/manifest", isAuthenticated, async (req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const awbs = Array.isArray(req.body?.awbs)
        ? req.body.awbs.map((value: unknown) => String(value || "").trim()).filter(Boolean)
        : [];
      const result = await generateWorldFirstManifest({
        awbs,
        generatePickup: Boolean(req.body?.generatePickup),
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not generate World First manifest.";
      console.error("World First manifest error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/world-first/manifest-print", isAuthenticated, async (req: any, res) => {
    try {
      if (!getWorldFirstConfigFromEnv()) {
        return res.status(400).json({ message: "World First API is not configured on the server." });
      }
      const manifestNo = String(req.query.manifestNo || "").trim();
      if (!manifestNo) {
        return res.status(400).json({ message: "Manifest number is required." });
      }
      const type = String(req.query.type || "AWB") === "label" ? "label" : "AWB";
      const pdf = await printWorldFirstManifest(manifestNo, type);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="wf-manifest-${manifestNo}.pdf"`);
      res.send(pdf);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not print World First manifest.";
      console.error("World First manifest print error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/shipments/:id/delhivery-track", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      if (!partner || !isDelhiveryPartner(partner.code, partner.name)) {
        return res.status(400).json({ message: "This shipment is not assigned to Delhivery" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "Book on Delhivery first, then track with the AWB." });
      }

      if (isDelhiveryB2bShipment(shipment)) {
        let b2bTrack = await trackDelhiveryB2bLrn(waybill).catch(() => null);
        if (!b2bTrack) {
          const b2b = getDelhiveryB2bConfigFromEnv();
          if (!b2b) {
            return res.status(400).json({
              message:
                "Delhivery B2B API is not configured. Add DELHIVERY_B2B_API_TOKEN, then restart the server.",
            });
          }
          const restTrack = await trackDelhiveryB2bShipment(b2b, waybill);
          if (restTrack) {
            return res.json({ ...restTrack, mode: "b2b" });
          }
          return res.status(404).json({
            message: `No B2B tracking found for LRN ${waybill}.`,
          });
        }
        return res.json({
          waybill: b2bTrack.awb,
          status: b2bTrack.status,
          origin: b2bTrack.origin,
          destination: b2bTrack.destination,
          orderNumber: b2bTrack.orderNumber,
          scans: b2bTrack.scans,
          mode: "b2b",
        });
      }

      const config = getDelhiveryConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "Delhivery API is not configured on the server." });
      }
      const tracking = await trackDelhiveryShipment(config, waybill);
      res.json({ ...tracking, mode: "c2c" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Delhivery tracking failed";
      console.error("Delhivery tracking error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/integrations/delhivery/tat", isAuthenticated, async (req: any, res) => {
    try {
      const originPin = String(req.query.origin_pin || req.query.origin || "").trim();
      const destPin = String(req.query.destination_pin || req.query.dest || "").trim();
      if (!originPin || !destPin) {
        return res.status(400).json({ message: "origin_pin and destination_pin are required" });
      }
      const config = getDelhiveryConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "Delhivery API is not configured on the server." });
      }
      const result = await getDelhiveryTat(config, {
        originPin,
        destPin,
        mot: (req.query.mot as "S" | "E" | "N") || "S",
        pdt: (req.query.pdt as "B2B" | "B2C") || "B2C",
        expectedPickupDate: req.query.expected_pickup_date as string,
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to calculate Delhivery TAT";
      res.status(502).json({ message });
    }
  });

  app.post("/api/shipments/:id/delhivery-cancel", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      if (!partner || !isDelhiveryPartner(partner.code, partner.name)) {
        return res.status(400).json({ message: "This shipment is not assigned to Delhivery" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "No active Delhivery waybill found on this shipment" });
      }
      if (isDelhiveryB2bShipment(shipment)) {
        const b2b = getDelhiveryB2bConfigFromEnv();
        if (!b2b) {
          return res.status(400).json({ message: "Delhivery B2B API is not configured on the server." });
        }
        await cancelDelhiveryB2bShipment(b2b, waybill);
      } else {
        const config = getDelhiveryConfigFromEnv();
        if (!config) {
          return res.status(400).json({ message: "Delhivery API is not configured on the server." });
        }
        await cancelDelhiveryShipment(config, waybill);
      }
      const cancelled = await storage.updateShipmentStatus(shipment.id, "cancelled");
      if (cancelled) {
        void notifyShipmentStatusUpdated(cancelled).catch((error) => {
          console.error("[shipment notify] Cancel WhatsApp/email failed", error);
        });
      }
      res.json({ success: true, message: `Delhivery shipment ${waybill} cancelled successfully.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to cancel Delhivery shipment";
      res.status(502).json({ message });
    }
  });

  app.post("/api/shipments/:id/delhivery-ewaybill", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "No active Delhivery waybill found on this shipment" });
      }
      const { ewbn, dcn } = req.body;
      if (!ewbn) {
        return res.status(400).json({ message: "E-Way Bill Number (ewbn) is required" });
      }
      const config = getDelhiveryConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "Delhivery API is not configured on the server." });
      }
      const result = await updateDelhiveryEwayBill(config, waybill, [
        {
          dcn: String(dcn || shipment.bookingNumber),
          ewbn: String(ewbn).trim(),
        },
      ]);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update E-Way Bill on Delhivery";
      res.status(502).json({ message });
    }
  });

  app.post("/api/shipments/:id/delhivery-edit", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }
      const waybill = (shipment.externalAwb || shipment.awbNumber || "").trim();
      if (!waybill) {
        return res.status(400).json({ message: "No active Delhivery waybill found on this shipment" });
      }
      const config = getDelhiveryConfigFromEnv();
      if (!config) {
        return res.status(400).json({ message: "Delhivery API is not configured on the server." });
      }
      const result = await editDelhiveryShipment(config, waybill, req.body);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to edit Delhivery shipment";
      res.status(502).json({ message });
    }
  });

  app.get("/api/shipments/:id/booking", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await getBookingSnapshot(officeId, req.params.id);
      res.json(snapshot);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error loading booking job:", error);
      res.status(500).json({ message: "Failed to load booking job" });
    }
  });

  app.get("/api/shipments/:id/booking/events", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await getBookingSnapshot(officeId, req.params.id);
      res.json(snapshot.events);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error loading booking events:", error);
      res.status(500).json({ message: "Failed to load booking events" });
    }
  });

  app.post("/api/shipments/:id/booking/validate", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const result = await validateBooking(officeId, req.params.id);
      res.json(result);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error validating booking:", error);
      res.status(500).json({ message: "Failed to validate booking" });
    }
  });

  app.post("/api/shipments/:id/booking/start", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await startBooking({
        officeId,
        shipmentId: req.params.id,
        operatorUserId: req.user.id,
      });
      res.json(snapshot);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error starting booking:", error);
      res.status(500).json({ message: "Failed to start booking" });
    }
  });

  app.post("/api/shipments/:id/booking/retry", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await startBooking({
        officeId,
        shipmentId: req.params.id,
        operatorUserId: req.user.id,
        retry: true,
      });
      res.json(snapshot);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error retrying booking:", error);
      res.status(500).json({ message: "Failed to retry booking" });
    }
  });

  app.post("/api/shipments/:id/booking/cancel", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await cancelPartnerBooking({
        officeId,
        shipmentId: req.params.id,
        operatorUserId: req.user.id,
      });
      res.json(snapshot);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      const message = error instanceof Error ? error.message : "Failed to cancel booking";
      console.error("Error cancelling booking:", error);
      res.status(502).json({ message });
    }
  });

  app.post("/api/shipments/:id/booking/resume", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const snapshot = await resumeBooking({
        officeId,
        shipmentId: req.params.id,
        operatorUserId: req.user.id,
      });
      res.json(snapshot);
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      console.error("Error resuming booking:", error);
      res.status(500).json({ message: "Failed to resume booking" });
    }
  });

  app.post("/api/partners/:id/test-connection", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const partner = await storage.getPartner(req.params.id);
      if (!partner || partner.officeId !== officeId) {
        return res.status(404).json({ message: "Partner not found" });
      }
      const result = await testPartnerConnection(partner);
      res.json(result);
    } catch (error) {
      console.error("Error testing partner connection:", error);
      res.status(500).json({ message: "Failed to test partner connection" });
    }
  });

  app.post("/api/shipments/:id/delhivery-sync", isAuthenticated, async (req: any, res) => {
    try {
      const officeId = await getOrCreateOffice(req.user.id);
      const shipment = await storage.getShipment(req.params.id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      const partner = shipment.courierPartnerId
        ? await storage.getPartner(shipment.courierPartnerId)
        : shipment.courierPartner;
      if (!partner || !isDelhiveryPartner(partner.code, partner.name)) {
        return res.status(400).json({ message: "This shipment is not assigned to Delhivery" });
      }

      const snapshot = await startBooking({
        officeId,
        shipmentId: req.params.id,
        operatorUserId: req.user.id,
      });

      if (snapshot.issues.length > 0 && snapshot.job?.status !== "booked") {
        return res.status(400).json({
          message: snapshot.issues.map((issue) => issue.message).join(" "),
          issues: snapshot.issues,
        });
      }

      const waybill = snapshot.job?.awbNumber || shipment.externalAwb;
      if (snapshot.job?.status === "booked" && waybill) {
        const updated = await storage.getShipment(req.params.id);
        return res.json({ waybill, shipment: updated });
      }

      if (snapshot.job?.status === "booking_failed") {
        return res.status(502).json({ message: snapshot.job.error || "Delhivery sync failed" });
      }

      const updated = await storage.getShipment(req.params.id);
      res.json({ waybill: waybill || null, shipment: updated, booking: snapshot });
    } catch (error) {
      if (error instanceof BookingEngineError) {
        return res.status(error.httpStatus).json({ message: error.message, code: error.code });
      }
      const message = error instanceof Error ? error.message : "Delhivery sync failed";
      console.error("Delhivery sync error:", error);
      res.status(502).json({ message });
    }
  });

  app.get("/api/shipments/:id/label", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const shipment = await storage.getShipment(id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      res.json({ shipment, office });
    } catch (error) {
      console.error("Error fetching label data:", error);
      res.status(500).json({ message: "Failed to fetch label data" });
    }
  });

  app.get("/api/shipments/:id/invoice", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const shipment = await storage.getShipment(id);
      if (!shipment || shipment.officeId !== officeId) {
        return res.status(404).json({ message: "Shipment not found" });
      }

      const office = await storage.getOfficeByUserId(userId);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      // Get or create invoice
      let invoice = await storage.getInvoiceByShipment(id);
      if (!invoice) {
        const invoiceNumber = `INV${Date.now().toString(36).toUpperCase()}`;
        invoice = await storage.createInvoice({
          shipmentId: id,
          invoiceNumber,
          subtotal: shipment.baseAmount || "0",
          gstAmount: shipment.gstAmount || "0",
          totalAmount: shipment.totalAmount,
        });
      }

      const payment = await storage.getPaymentByShipment(id);

      res.json({ invoice, shipment, office, payment });
    } catch (error) {
      console.error("Error fetching invoice data:", error);
      res.status(500).json({ message: "Failed to fetch invoice data" });
    }
  });

  // Reports routes
  app.get("/api/reports", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const parsed = parseShipmentAnalyticsFilters(req.query as Record<string, unknown>);
      if (!parsed.from || !parsed.to) {
        return res.status(400).json({ message: "From and to dates are required in YYYY-MM-DD format" });
      }

      const reportData = await storage.getReportData(scope.officeId, parsed.from, parsed.to, scope.branchId, {
        partnerId: parsed.partnerId,
        shipmentType: parsed.shipmentType,
        importSource: parsed.importSource,
      });
      res.json(reportData);
    } catch (error) {
      console.error("Error fetching reports:", error);
      res.status(500).json({ message: "Failed to fetch reports" });
    }
  });

  app.get("/api/reports/export", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const officeId = scope.officeId;
      const { type } = req.query;
      const parsed = parseShipmentAnalyticsFilters(req.query as Record<string, unknown>);

      // Validate parameters
      const typeResult = reportTypeSchema.safeParse(type);

      if (!typeResult.success) {
        return res.status(400).json({ message: "Invalid report type" });
      }
      if (!parsed.from || !parsed.to) {
        return res.status(400).json({ message: "From and to dates are required in YYYY-MM-DD format" });
      }

      const reportData = await storage.getReportData(officeId, parsed.from, parsed.to, scope.branchId, {
        partnerId: parsed.partnerId,
        shipmentType: parsed.shipmentType,
        importSource: parsed.importSource,
      });

      let csvContent = "";
      let filename = "";

      switch (typeResult.data) {
        case "date_wise":
          csvContent = "Date,Bookings,Revenue\n";
          reportData.dateWise.forEach((row) => {
            csvContent += `${row.date},${row.bookings},${row.revenue}\n`;
          });
          filename = `date_wise_report_${parsed.from}_${parsed.to}.csv`;
          break;
        case "customer_wise":
          csvContent = "Customer,Bookings,Revenue\n";
          reportData.customerWise.forEach((row) => {
            csvContent += `"${row.customerName}",${row.bookings},${row.revenue}\n`;
          });
          filename = `customer_wise_report_${parsed.from}_${parsed.to}.csv`;
          break;
        case "partner_wise":
          csvContent = "Partner,Bookings,Revenue\n";
          reportData.partnerWise.forEach((row) => {
            csvContent += `"${row.partnerName}",${row.bookings},${row.revenue}\n`;
          });
          filename = `partner_wise_report_${parsed.from}_${parsed.to}.csv`;
          break;
        default: {
          const exhaustive: never = typeResult.data;
          return res.status(400).json({ message: `Unsupported report type: ${exhaustive}` });
        }
      }

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(csvContent);
    } catch (error) {
      console.error("Error exporting report:", error);
      res.status(500).json({ message: "Failed to export report" });
    }
  });

  // Quotation routes
  app.get("/api/quotations", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      await ensurePickupTables();
      const quotations = await storage.getQuotationsByOffice(scope.officeId);
      if (scope.branchId === undefined) {
        res.json(quotations);
        return;
      }
      if (!scope.branchId) {
        res.json([]);
        return;
      }
      const requests = await storage.getBookingRequestsByOffice(scope.officeId, scope.branchId);
      const requestIds = new Set(requests.map((request) => request.id));
      res.json(
        quotations.filter(
          (quote) => Boolean(quote.bookingRequestId) && requestIds.has(quote.bookingRequestId as string),
        ),
      );
    } catch (error) {
      console.error("Error fetching quotations:", error);
      res.status(500).json({ message: "Failed to fetch quotations" });
    }
  });

  app.get("/api/quotations/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const quotation = await storage.getQuotation(id);
      if (!quotation || quotation.officeId !== officeId) {
        return res.status(404).json({ message: "Quotation not found" });
      }
      res.json(quotation);
    } catch (error) {
      console.error("Error fetching quotation:", error);
      res.status(500).json({ message: "Failed to fetch quotation" });
    }
  });

  app.post("/api/quotations", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const officeId = await getOrCreateOffice(userId);

      const validated = quotationCreateSchema.parse(req.body);

      // Verify courierPartnerId if provided
      if (validated.courierPartnerId) {
        const partner = await storage.getPartner(validated.courierPartnerId);
        if (!partner || partner.officeId !== officeId) {
          return res.status(400).json({ message: "Invalid courier partner" });
        }
      }

      const quotation = await storage.createQuotation({
        ...validated,
        officeId,
        validUntil: validated.validUntil ? new Date(validated.validUntil) : null,
      });
      res.json(quotation);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating quotation:", error);
      res.status(500).json({ message: "Failed to create quotation" });
    }
  });

  app.patch("/api/quotations/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const existing = await storage.getQuotation(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      const validated = quotationCreateSchema.partial().parse(req.body);
      const quotation = await storage.updateQuotation(id, {
        ...validated,
        validUntil: validated.validUntil ? new Date(validated.validUntil) : undefined,
      });
      res.json(quotation);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating quotation:", error);
      res.status(500).json({ message: "Failed to update quotation" });
    }
  });

  app.delete("/api/quotations/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const existing = await storage.getQuotation(id);
      if (!existing || existing.officeId !== officeId) {
        return res.status(403).json({ message: "Access denied" });
      }

      await storage.deleteQuotation(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting quotation:", error);
      res.status(500).json({ message: "Failed to delete quotation" });
    }
  });

  // Booking Request routes (for authenticated users)
  app.get("/api/booking-requests", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const officeId = scope.officeId;
      const requests = await storage.getBookingRequestsByOffice(
        officeId,
        scope.branchId,
      );
      await ensurePickupTables();
      let quotes: Awaited<ReturnType<typeof storage.getQuotationsByOffice>> = [];
      try {
        quotes = await storage.getQuotationsByOffice(officeId);
      } catch (quoteError) {
        console.error("Quotation enrich failed:", quoteError);
      }
      const quotesById = new Map(quotes.map((quote) => [quote.id, quote]));
      const quotesByRequest = new Map(
        quotes
          .filter((quote) => quote.bookingRequestId)
          .map((quote) => [quote.bookingRequestId as string, quote]),
      );
      const quotesByJob = new Map(
        quotes
          .filter((quote) => quote.pickupJobId)
          .map((quote) => [quote.pickupJobId as string, quote]),
      );
      try {
        const displayJobs = await storage.getPickupJobsByOffice(officeId, scope.branchId);
        const displayJobsByRequest = new Map(displayJobs.map((job) => [job.bookingRequestId, job]));
        const partners = await storage.getPickupPartnersByOffice(officeId);
        const partnersById = new Map(partners.map((partner) => [partner.id, partner]));
        res.json(
          (await withBookingIntake(requests)).map((request) => {
            const job = displayJobsByRequest.get(request.id);
            const partner = job?.partnerId ? partnersById.get(job.partnerId) : undefined;
            const quote =
              (job?.quotationId ? quotesById.get(job.quotationId) : undefined) ||
              quotesByRequest.get(request.id) ||
              (job?.id ? quotesByJob.get(job.id) : undefined);
            return {
              ...request,
              pickupJob: job
                ? {
                    id: job.id,
                    status: job.status,
                    partnerId: job.partnerId,
                    partnerName: partner?.name || null,
                    quotationId: job.quotationId,
                  }
                : null,
              quotation: quote
                ? {
                    id: quote.id,
                    quotationNumber: quote.quotationNumber,
                    totalAmount: quote.totalAmount,
                    status: quote.status,
                  }
                : null,
            };
          }),
        );
      } catch (pickupError) {
        console.error("Pickup job enrich failed:", pickupError);
        res.json(
          (await withBookingIntake(requests)).map((request) => {
            const quote = quotesByRequest.get(request.id);
            return {
              ...request,
              pickupJob: null,
              quotation: quote
                ? {
                    id: quote.id,
                    quotationNumber: quote.quotationNumber,
                    totalAmount: quote.totalAmount,
                    status: quote.status,
                  }
                : null,
            };
          }),
        );
      }
    } catch (error) {
      console.error("Error fetching booking requests:", error);
      res.status(500).json({ message: "Failed to fetch booking requests" });
    }
  });

  app.post("/api/booking-requests/bulk-delete", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.map((id: unknown) => String(id || "").trim()).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return res.status(400).json({ message: "Select at least one booking to delete." });
      }

      const owned = (
        await Promise.all(ids.map((id: string) => storage.getBookingRequest(id)))
      ).filter(
        (request): request is NonNullable<typeof request> =>
          Boolean(request) &&
          request!.officeId === scope.officeId &&
          hubCanAccessStoreRecord(scope, request!.branchId),
      );
      const ownedIds = owned.map((request) => request.id);
      if (ownedIds.length === 0) {
        return res.status(404).json({ message: "No matching bookings found to delete." });
      }

      const deleted = await storage.deleteBookingRequests(scope.officeId, ownedIds);
      res.json({ deleted, requested: ids.length });
    } catch (error) {
      console.error("Bulk delete booking requests error:", error);
      res.status(500).json({ message: "Failed to delete bookings" });
    }
  });

  app.get("/api/booking-requests/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const officeId = await getOrCreateOffice(userId);

      const request = await storage.getBookingRequest(id);
      const scope = await resolveHubDataScope(req);
      if (
        !request ||
        request.officeId !== officeId ||
        !hubCanAccessStoreRecord(scope, request.branchId)
      ) {
        return res.status(404).json({ message: "Booking request not found" });
      }
      res.json(request);
    } catch (error) {
      console.error("Error fetching booking request:", error);
      res.status(500).json({ message: "Failed to fetch booking request" });
    }
  });

  app.delete("/api/booking-requests/:id", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const existing = await storage.getBookingRequest(req.params.id);
      if (
        !existing ||
        existing.officeId !== scope.officeId ||
        !hubCanAccessStoreRecord(scope, existing.branchId)
      ) {
        return res.status(404).json({ message: "Booking request not found" });
      }
      const deleted = await storage.deleteBookingRequests(scope.officeId, [existing.id]);
      if (!deleted) {
        return res.status(404).json({ message: "Booking request not found" });
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete booking request error:", error);
      res.status(500).json({ message: "Failed to delete booking" });
    }
  });

  async function loadScopedEnquiry(req: any, res: Response) {
    const scope = await resolveHubDataScope(req);
    const existing = await storage.getBookingRequest(req.params.id);
    if (!existing || existing.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, existing.branchId)) {
      res.status(404).json({ message: "Enquiry not found" });
      return null;
    }
    return existing;
  }

  // Edit an enquiry after the call: status, call notes, parcel and route details, agreed price.
  app.patch("/api/booking-requests/:id/details", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await loadScopedEnquiry(req, res);
      if (!existing) return;
      const parsed = enquiryDetailsSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.issues[0]?.message || "Invalid details" });
      }
      res.json(await updateEnquiryDetails(existing, parsed.data));
    } catch (error) {
      console.error("Update enquiry details error:", error);
      res.status(500).json({ message: "Could not save the enquiry" });
    }
  });

  app.get("/api/booking-requests/:id/confirmation", isAuthenticated, async (req: any, res) => {
    const existing = await loadScopedEnquiry(req, res);
    if (!existing) return;
    res.json({ text: confirmationText(existing), waLink: confirmationWaLink(existing) });
  });

  app.post("/api/booking-requests/:id/send-confirmation", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await loadScopedEnquiry(req, res);
      if (!existing) return;
      res.json(await sendEnquiryConfirmation(existing));
    } catch (error) {
      console.error("Send enquiry confirmation error:", error);
      res.status(500).json({ message: (error as Error).message || "Could not send the confirmation" });
    }
  });

  // Staff sent it from their own WhatsApp (wa.me) — record it.
  app.post("/api/booking-requests/:id/confirmation-sent-manually", isAuthenticated, async (req: any, res) => {
    const existing = await loadScopedEnquiry(req, res);
    if (!existing) return;
    const [updated] = await db
      .update(bookingRequests)
      .set({
        confirmationStatus: "sent",
        confirmationSentAt: new Date(),
        confirmationError: null,
        ...(existing.status === "pending" ? { status: "reviewed", reviewedAt: new Date() } : {}),
      })
      .where(eq(bookingRequests.id, existing.id))
      .returning();
    res.json(updated);
  });

  /* ---------------- Enquiry follow-up reminders ---------------- */

  // Open follow-ups for this office (and the caller's store, for Hub logins).
  app.get("/api/enquiry-follow-ups", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      res.json(await listEnquiryFollowUps(scope.officeId, scope.branchId));
    } catch (error) {
      console.error("List enquiry follow-ups error:", error);
      res.status(500).json({ message: "Could not load follow-ups" });
    }
  });

  // Set or reschedule (snooze) the follow-up on an enquiry.
  app.put("/api/booking-requests/:id/follow-up", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await loadScopedEnquiry(req, res);
      if (!existing) return;
      const parsed = followUpInputSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.issues[0]?.message || "Invalid follow-up" });
      }
      res.json(await setEnquiryFollowUp(existing, parsed.data, actorName(req)));
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not set the follow-up" });
    }
  });

  app.post("/api/booking-requests/:id/follow-up/done", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await loadScopedEnquiry(req, res);
      if (!existing) return;
      if (!existing.followUpAt) return res.status(400).json({ message: "This enquiry has no follow-up" });
      const parsed = followUpDoneSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ message: "Invalid outcome" });
      res.json(await completeEnquiryFollowUp(existing, actorName(req), parsed.data.outcome));
    } catch (error) {
      console.error("Complete enquiry follow-up error:", error);
      res.status(500).json({ message: "Could not mark the follow-up done" });
    }
  });

  app.delete("/api/booking-requests/:id/follow-up", isAuthenticated, async (req: any, res) => {
    try {
      const existing = await loadScopedEnquiry(req, res);
      if (!existing) return;
      res.json(await clearEnquiryFollowUp(existing));
    } catch (error) {
      console.error("Clear enquiry follow-up error:", error);
      res.status(500).json({ message: "Could not remove the follow-up" });
    }
  });

  /** A staff profile or pickup partner in this organisation (and the caller's store, for Hub users). */
  async function resolveAssignee(req: any, officeId: string, type: string, id: string) {
    const scope = await resolveHubDataScope(req);
    if (type === "pickup_partner") {
      const [p] = await db.select().from(pickupPartnersTable).where(eq(pickupPartnersTable.id, id));
      if (!p || p.officeId !== officeId) return null;
      if (scope.branchId !== undefined && p.branchId && p.branchId !== scope.branchId) return null;
      return { type: "pickup_partner", id: p.id, name: p.name, branchId: p.branchId };
    }
    const [p] = await db.select().from(hubStaffProfiles).where(eq(hubStaffProfiles.id, id));
    if (!p || p.officeId !== officeId) return null;
    if (scope.branchId !== undefined && p.branchId !== scope.branchId) return null;
    return { type: "staff", id: p.id, name: p.name, branchId: p.branchId };
  }

  // Assign enquiries to the staff member who will follow them up.
  app.post("/api/booking-requests/assign-staff", isAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        ids: z.array(z.string().min(1)).min(1).max(500),
        staffId: z.string().trim().max(80).nullable(),
      }).parse(req.body || {});
      const scope = await resolveHubDataScope(req);
      let assignee: { id: string; name: string } | null = null;
      if (body.staffId) {
        assignee = await resolveAssignee(req, scope.officeId, "staff", body.staffId);
        if (!assignee) return res.status(400).json({ message: "Pick a staff member from this store" });
      }
      const conditions = [eq(bookingRequests.officeId, scope.officeId), inArray(bookingRequests.id, body.ids)];
      if (scope.branchId !== undefined) {
        if (!scope.branchId) return res.status(403).json({ message: "This login isn't assigned to a store" });
        conditions.push(eq(bookingRequests.branchId, scope.branchId));
      }
      const updated = await db
        .update(bookingRequests)
        .set({
          assignedStaffId: assignee?.id ?? null,
          assignedStaffName: assignee?.name ?? null,
          assignedAt: assignee ? new Date() : null,
        })
        .where(and(...conditions))
        .returning({ id: bookingRequests.id, requestNumber: bookingRequests.requestNumber });
      res.json({
        updated: updated.length,
        name: assignee?.name || null,
        requestNumber: updated.length === 1 ? updated[0].requestNumber : undefined,
      });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not assign" });
    }
  });

  /* ---------------- Shipment staff tasks (packing, handling, …) ---------------- */

  async function loadScopedShipment(req: any, res: Response, shipmentId: string) {
    const scope = await resolveHubDataScope(req);
    const shipment = await storage.getShipment(shipmentId);
    if (!shipment || shipment.officeId !== scope.officeId || !hubCanAccessStoreRecord(scope, (shipment as any).branchId)) {
      res.status(404).json({ message: "Shipment not found" });
      return null;
    }
    return { shipment, scope };
  }

  app.get("/api/shipments/:id/staff-tasks", isAuthenticated, async (req: any, res) => {
    try {
      const loaded = await loadScopedShipment(req, res, req.params.id);
      if (!loaded) return;
      res.json(await listTasksForEntity(loaded.scope.officeId, "shipment", loaded.shipment.id));
    } catch (error) {
      res.status(500).json({ message: (error as Error).message || "Could not load tasks" });
    }
  });

  app.post("/api/shipments/:id/staff-tasks", isAuthenticated, async (req: any, res) => {
    try {
      const loaded = await loadScopedShipment(req, res, req.params.id);
      if (!loaded) return;
      const body = z.object({
        task: z.enum(Object.keys(STAFF_TASK_TYPES) as [StaffTaskType, ...StaffTaskType[]]),
        staffType: z.enum(["staff", "pickup_partner"]).default("staff"),
        staffId: z.string().trim().max(80).nullable().optional(),
        notes: z.string().trim().max(500).nullable().optional(),
        done: z.boolean().optional(),
      }).parse(req.body || {});
      const assignee = body.staffId
        ? await resolveAssignee(req, loaded.scope.officeId, body.staffType, body.staffId)
        : null;
      if (body.staffId && !assignee) return res.status(400).json({ message: "Pick someone from this store" });
      const actor = req.hubActor as { id?: string | null; name?: string; type?: string } | undefined;
      const task = await createTask({
        officeId: loaded.scope.officeId,
        branchId: (loaded.shipment as any).branchId || null,
        entityType: "shipment",
        entityId: loaded.shipment.id,
        entityLabel: loaded.shipment.bookingNumber,
        task: body.task,
        staffType: assignee?.type || body.staffType,
        staffId: assignee?.id || null,
        staffName: assignee?.name || null,
        notes: body.notes,
        assignedByName: actor?.name || "Hub",
      });
      const result = body.done
        ? await updateTask(task.id, {
            status: "done",
            doneBy: assignee ? { id: assignee.id, name: assignee.name } : { id: actor?.id || null, name: actor?.name || "Hub" },
          })
        : task;
      res.json({ ...result, bookingNumber: loaded.shipment.bookingNumber });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not add the task" });
    }
  });

  app.patch("/api/staff-tasks/:id", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const task = await getTask(scope.officeId, req.params.id);
      if (!task || !hubCanAccessStoreRecord(scope, task.branch_id)) {
        return res.status(404).json({ message: "Task not found" });
      }
      const body = z.object({
        status: z.enum(["assigned", "done"]).optional(),
        staffType: z.enum(["staff", "pickup_partner"]).optional(),
        staffId: z.string().trim().max(80).nullable().optional(),
      }).parse(req.body || {});
      let staff: { type: string; id: string | null; name: string | null } | undefined;
      if (body.staffId !== undefined) {
        if (body.staffId) {
          const a = await resolveAssignee(req, scope.officeId, body.staffType || task.staff_type, body.staffId);
          if (!a) return res.status(400).json({ message: "Pick someone from this store" });
          staff = { type: a.type, id: a.id, name: a.name };
        } else {
          staff = { type: task.staff_type, id: null, name: null };
        }
      }
      const actor = req.hubActor as { id?: string | null; name?: string; type?: string } | undefined;
      // Signed-in staff get the credit for what they finish; an admin ticking it off credits the assignee.
      const doneBy =
        actor?.type === "staff" && actor.id
          ? { id: actor.id, name: actor.name || "Staff" }
          : (staff?.id || task.staff_id)
            ? { id: (staff?.id || task.staff_id) as string, name: (staff?.name || task.staff_name || "Staff") as string }
            : { id: actor?.id || null, name: actor?.name || "Hub" };
      const updated = await updateTask(task.id, { status: body.status, staff, doneBy });
      res.json({ ...updated, bookingNumber: task.entity_label });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not update the task" });
    }
  });

  app.delete("/api/staff-tasks/:id", isAuthenticated, async (req: any, res) => {
    try {
      const scope = await resolveHubDataScope(req);
      const task = await getTask(scope.officeId, req.params.id);
      if (!task || !hubCanAccessStoreRecord(scope, task.branch_id)) {
        return res.status(404).json({ message: "Task not found" });
      }
      await deleteTask(task.id);
      res.json({ deleted: true });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not delete the task" });
    }
  });

  // XGoo Command: move enquiries to an XGoo Hub (or back to Command only).
  app.post("/api/booking-requests/assign-hub", isAuthenticated, async (req: any, res) => {
    try {
      const office = await requireSuperAdmin(req, res);
      if (!office) return;
      const body = z.object({
        ids: z.array(z.string().min(1)).min(1).max(500),
        branchId: z.string().trim().max(80).nullable(),
      }).parse(req.body || {});
      if (body.branchId) {
        const branch = await storage.getBranch(body.branchId);
        if (!branch || branch.officeId !== office.id) {
          return res.status(400).json({ message: "Pick one of your XGoo Hubs" });
        }
      }
      const updated = await db
        .update(bookingRequests)
        .set({ branchId: body.branchId })
        .where(and(eq(bookingRequests.officeId, office.id), inArray(bookingRequests.id, body.ids)))
        .returning({ id: bookingRequests.id });
      res.json({ updated: updated.length });
    } catch (error) {
      res.status(400).json({ message: (error as Error).message || "Could not move enquiries" });
    }
  });

  app.patch("/api/booking-requests/:id/status", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id;
      const { id } = req.params;
      const { status, convertedShipmentId } = req.body;
      const officeId = await getOrCreateOffice(userId);

      const existing = await storage.getBookingRequest(id);
      const scope = await resolveHubDataScope(req);
      if (
        !existing ||
        existing.officeId !== officeId ||
        !hubCanAccessStoreRecord(scope, existing.branchId)
      ) {
        return res.status(403).json({ message: "Access denied" });
      }

      const updated = await storage.updateBookingRequestStatus(id, status, convertedShipmentId);
      if (updated && existing.status !== status) {
        const bookingMessages: Record<string, { title: string; body: string }> = {
          reviewed: {
            title: "Booking under review",
            body: `XGoo is reviewing request #${existing.requestNumber}.`,
          },
          approved: {
            title: "Booking approved",
            body: `Request #${existing.requestNumber} is approved. Pickup confirmation will follow.`,
          },
          rejected: {
            title: "Booking update",
            body: `Request #${existing.requestNumber} could not be accepted. Contact XGoo support for help.`,
          },
          converted: {
            title: "Shipment created",
            body: `Request #${existing.requestNumber} is now an active shipment.`,
          },
        };
        const message = bookingMessages[status];
        if (message) {
          triggerCustomerNotification(
            existing.customerUserId,
            message.title,
            message.body,
            `booking_${status}`,
            { bookingRequestId: existing.id, requestNumber: existing.requestNumber },
          );
        }
      }
      res.json(updated);
    } catch (error) {
      console.error("Error updating booking request:", error);
      res.status(500).json({ message: "Failed to update booking request" });
    }
  });

  // Default office for the public booking portal (single booking system)
  app.get("/api/public/booking-office", async (_req, res) => {
    try {
      const office = await storage.getDefaultBookingOffice();
      if (!office || !office.publicSlug) {
        return res.status(404).json({ message: "Booking is not available yet" });
      }
      res.json({
        id: office.id,
        name: office.name,
        city: office.city,
        state: office.state,
        phone: office.phone,
        email: office.email,
        slug: office.publicSlug,
        pickupSettings: mergePickupSettings(
          (office as { pickupSettings?: unknown }).pickupSettings,
        ),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("Error fetching booking office:", message);
      res.status(503).json({
        message: "Booking service is temporarily unavailable",
        hint: process.env.VERCEL
          ? "Check DATABASE_URL or DATABASE_POOL_URL in Vercel environment variables."
          : "Check DATABASE_URL and database connectivity.",
      });
    }
  });

  app.get("/api/public/referral/program", async (_req, res) => {
    try {
      const office = await storage.getDefaultBookingOffice();
      if (!office) {
        return res.status(404).json({ message: "Referral program is not available yet" });
      }
      res.json(await getPublicReferralProgram(office.id));
    } catch (error) {
      console.error("Error loading public referral program:", error);
      res.status(500).json({ message: "Failed to load referral program" });
    }
  });

  app.get("/api/health", async (_req, res) => {
    try {
      await verifyDatabaseConnection();
      res.json({ ok: true, database: "connected", host: databaseHost, openai: isOpenAiConfigured() ? "configured" : "missing" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("Health check failed:", message);
      const usePooler =
        Boolean(process.env.VERCEL) &&
        databaseHost.startsWith("db.") &&
        databaseHost.endsWith(".supabase.co");
      res.status(503).json({
        ok: false,
        database: "disconnected",
        host: databaseHost,
        openai: isOpenAiConfigured() ? "configured" : "missing",
        error: message,
        hint: usePooler
          ? "Direct Supabase host (db.*.supabase.co) often fails on Vercel. Use the Connection Pooler URL (port 6543) as DATABASE_POOL_URL in Vercel."
          : "Verify DATABASE_URL / DATABASE_POOL_URL and redeploy.",
      });
    }
  });

  // Public booking portal routes (no auth required)
  app.get("/api/public/office/:slug", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const hubQuery = typeof req.query.hub === "string" ? req.query.hub.trim() : "";
      let hub: {
        id: string;
        name: string;
        city: string | null;
        state: string | null;
        address: string | null;
        pincode: string | null;
        phone: string | null;
        lat: string | null;
        lng: string | null;
      } | null = null;
      if (hubQuery) {
        const branch = await storage.getBranch(hubQuery);
        if (branch && branch.officeId === office.id && branch.isActive !== false) {
          hub = {
            id: branch.id,
            name: branch.name,
            city: branch.city ?? null,
            state: branch.state ?? null,
            address: branch.address ?? null,
            pincode: branch.pincode ?? null,
            phone: branch.phone ?? null,
            lat: branch.lat != null ? String(branch.lat) : null,
            lng: branch.lng != null ? String(branch.lng) : null,
          };
        }
      }
      // Return limited public info
      res.json({
        id: office.id,
        name: office.name,
        city: office.city,
        state: office.state,
        phone: office.phone,
        email: office.email,
        pickupSettings: mergePickupSettings(
          (office as { pickupSettings?: unknown }).pickupSettings,
        ),
        hub,
      });
    } catch (error) {
      console.error("Error fetching public office:", error);
      res.status(500).json({ message: "Failed to fetch office" });
    }
  });

  app.get("/api/public/office/:slug/pickup-settings", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      res.json(
        mergePickupSettings((office as { pickupSettings?: unknown }).pickupSettings),
      );
    } catch (error) {
      console.error("Error fetching pickup settings:", error);
      res.status(500).json({ message: "Failed to fetch pickup settings" });
    }
  });

  app.get("/api/public/office/:slug/app-banners", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      res.json({
        banners: publishedAppBanners(
          (office as { appBannerSettings?: unknown }).appBannerSettings,
        ),
      });
    } catch (error) {
      console.error("Error fetching app banners:", error);
      res.status(500).json({ message: "Failed to fetch app banners" });
    }
  });

  app.get("/api/public/office/:slug/partners", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const partners = await storage.getPartnersByOffice(office.id);
      // Return limited partner info for public view
      res.json(partners.filter(p => p.isActive).map(p => ({
        id: p.id,
        name: p.name,
        code: p.code,
      })));
    } catch (error) {
      console.error("Error fetching partners:", error);
      res.status(500).json({ message: "Failed to fetch partners" });
    }
  });

  app.get("/api/public/store/:storeId", async (req, res) => {
    try {
      res.json(await getPublicStorefront(req.params.storeId));
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      if (status >= 500) console.error("Error loading public storefront:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to load store",
      });
    }
  });

  app.post("/api/public/store/:storeId/orders", async (req, res) => {
    try {
      const input = publicStoreOrderSchema.parse(req.body || {});
      res.json(await createPublicStoreOrder(req.params.storeId, input));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Validation error" });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      if (status >= 500) console.error("Error creating public store order:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to save delivery details",
      });
    }
  });

  app.post("/api/public/office/:slug/booking-request", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const validated = parseBookingRequestBody(req.body);
      const lockedHub = await resolveLockedHubForOffice(
        office.id,
        readRequestedHubBranchId(req.body),
      );
      if (
        !lockedHub &&
        await respondIfOutsideServiceArea(res, office.id, {
          lat: (req.body as { pickupLat?: string | number | null }).pickupLat,
          lng: (req.body as { pickupLng?: string | number | null }).pickupLng,
          pincode: validated.senderPincode,
        })
      ) {
        return;
      }
      const branchId = lockedHub?.id ?? await resolveBranchIdForBooking(office.id, validated);
      const phone = normalizeCustomerPhone(validated.senderPhone);
      const existingCustomer = phone.length >= 10
        ? await storage.getCustomerUserByPhone(office.id, phone)
        : undefined;
      const customerUser = existingCustomer
        || (phone.length >= 10
          ? await createOtpCustomerUser({
              officeId: office.id,
              name: validated.senderName,
              phone,
              email: validated.senderEmail || null,
              address: validated.senderAddress,
            })
          : undefined);

      const referral = await resolveReferralAttribution({
        officeId: office.id,
        customerUserId: customerUser?.id,
        senderPhone: phone,
        referralCode: typeof req.body?.referralCode === "string" ? req.body.referralCode : null,
      });
      const clientSource = String((req.body as { source?: string })?.source || "");
      const storeDrop = lockedHub && isStoreCounterDropIn(req.body, clientSource);
      const source = lockedHub
        ? clientSource === "hub_kiosk"
          ? "hub_kiosk"
          : storeDrop
            ? "hub_counter_drop"
            : "hub_qr"
        : clientSource === "hub_kiosk"
          ? "hub_kiosk"
          : "website";
      const request = await storage.createBookingRequest({
        ...validated,
        officeId: office.id,
        branchId,
        customerUserId: customerUser?.id,
        referralCode: referral.referralCode,
        referredByPartnerId: referral.referredByPartnerId,
        source,
        status: "pending",
      });
      await saveBookingIntake(request, req.body, storeDrop ? "store_drop" : "doorstep_pickup");

      triggerBookingRequestWhatsApp(
        (office as { whatsappSettings?: unknown }).whatsappSettings,
        request,
      );
      if (!storeDrop) {
        void assignPickupJob(request).catch((error) => {
          console.error("Pickup assign failed:", error);
        });
      }

      res.json({
        success: true,
        id: request.id,
        requestNumber: request.requestNumber,
        accountCreated: Boolean(customerUser && !existingCustomer),
        accountExists: Boolean(existingCustomer),
        message:
          existingCustomer?.accountType === "business"
            ? storeDrop
              ? "Your drop-in request is in. Sign in to XGoo Pro to track it."
              : "Your pickup request is in. Sign in to XGoo Pro to track it."
            : existingCustomer
              ? storeDrop
                ? "Your drop-in request is in. Sign in with this mobile number and OTP to track it."
                : "Your pickup request is in. Sign in with this mobile number and OTP to track it."
              : storeDrop
                ? "Your drop-in request is in. We created your XGoo Go account — sign in with this mobile number and OTP."
                : "Your pickup request is in. We created your XGoo Go account — sign in with this mobile number and OTP.",
        ...bookingWhatsAppExtras(
          (office as { whatsappSettings?: unknown }).whatsappSettings,
          request.requestNumber,
        ),
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = httpStatusFromError(error);
      if (status >= 500) console.error("Error creating booking request:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to submit booking request",
      });
    }
  });

  async function liveTrackForShipment(shipment: {
    courierPartnerId?: string | null;
    courierPartner?: { code?: string | null; name?: string | null } | null;
    awbNumber?: string | null;
    externalAwb?: string | null;
    channelOrderId?: string | null;
  }) {
    const partner =
      shipment.courierPartner ||
      (shipment.courierPartnerId ? await storage.getPartner(shipment.courierPartnerId) : undefined);
    const hint = partner
      ? isDelhiveryPartner(partner.code, partner.name)
        ? "delhivery"
        : isWorldFirstPartner(partner.code, partner.name)
          ? "world-first"
          : null
      : null;
    const awb = (shipment.externalAwb || shipment.awbNumber || shipment.channelOrderId || "").trim();
    if (!awb) return null;
    return lookupConnectedCourierTracking(awb, hint);
  }

  function shipmentTrackPayload(
    shipment: {
      bookingNumber: string;
      awbNumber?: string | null;
      externalAwb?: string | null;
      xgooOrderId?: string | null;
      channelOrderId?: string | null;
      status: string;
      senderCity?: string | null;
      receiverCity?: string | null;
      serviceType: string;
      weight: string;
      bookedAt?: Date | null;
      pickedUpAt?: Date | null;
      deliveredAt?: Date | null;
    },
    tracking: ReturnType<typeof trackingFromBookingRequest>,
    live?: Awaited<ReturnType<typeof lookupConnectedCourierTracking>>,
  ) {
    const merged = live ? mergeLiveCourierTracking(tracking, live) : tracking;
    return {
      kind: "shipment" as const,
      bookingNumber: shipment.bookingNumber,
      awbNumber: live?.awb || shipment.awbNumber || shipment.externalAwb || null,
      orderId: shipment.xgooOrderId || shipment.channelOrderId || null,
      status: merged.overallStatus,
      senderCity: live?.origin || shipment.senderCity,
      receiverCity: live?.destination || shipment.receiverCity,
      serviceType: shipment.serviceType,
      weight: shipment.weight,
      bookedAt: shipment.bookedAt,
      pickedUpAt: shipment.pickedUpAt,
      deliveredAt: shipment.deliveredAt,
      courierName: live?.courierName || null,
      liveSource: live?.courier || null,
      tracking: merged,
    };
  }

  // Public track: Hub booking/order/AWB, then live Delhivery and World First APIs.
  async function resolvePublicTrack(officeId: string | null, raw: string) {
    const shipmentDirect = officeId
      ? (await storage.getShipmentByOfficeAndTracking(officeId, raw)) ||
        (await storage.getShipmentByTracking(raw))
      : await storage.getShipmentByTracking(raw);
    if (shipmentDirect) {
      const tracking = trackingFromBookingRequest(
        {
          status: "converted",
          createdAt: shipmentDirect.bookedAt ?? shipmentDirect.createdAt,
          senderCity: shipmentDirect.senderCity,
          senderState: shipmentDirect.senderState,
          senderAddress: shipmentDirect.senderAddress,
          receiverCity: shipmentDirect.receiverCity,
          receiverState: shipmentDirect.receiverState,
          receiverAddress: shipmentDirect.receiverAddress,
        },
        shipmentDirect,
      );
      const live = await liveTrackForShipment(shipmentDirect);
      return shipmentTrackPayload(shipmentDirect, tracking, live);
    }

    const br = officeId ? await storage.getBookingRequestByOfficeAndRequestNumber(officeId, raw) : undefined;
    if (br?.convertedShipmentId) {
      const s = await storage.getShipment(br.convertedShipmentId);
      if (s) {
        const tracking = trackingFromBookingRequest(br, s);
        const live = await liveTrackForShipment(s);
        return shipmentTrackPayload(s, tracking, live);
      }
    }
    if (br) {
      const tracking = trackingFromBookingRequest(br, null);
      return {
        kind: "booking_request" as const,
        requestNumber: br.requestNumber,
        status: br.status,
        senderCity: br.senderCity,
        receiverCity: br.receiverCity,
        createdAt: br.createdAt,
        message:
          "Your request is with the office. When it becomes a shipment, full tracking will appear here.",
        courierName: null,
        liveSource: null,
        tracking,
      };
    }

    const live = await lookupConnectedCourierTracking(raw);
    if (!live) return null;
    return {
      kind: "shipment" as const,
      bookingNumber: live.orderNumber || live.awb,
      awbNumber: live.awb,
      orderId: live.orderNumber,
      status: live.status,
      senderCity: live.origin,
      receiverCity: live.destination,
      serviceType: live.courier === "world-first" ? "air" : "surface",
      weight: "",
      bookedAt: null,
      pickedUpAt: null,
      deliveredAt: null,
      courierName: live.courierName,
      liveSource: live.courier,
      tracking: trackingFromCourierOnly(live),
    };
  }

  app.get("/api/public/office/:slug/track/:trackingNumber", async (req, res) => {
    try {
      const { slug, trackingNumber: rawParam } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const raw = decodeURIComponent(rawParam || "").trim();
      if (!raw) {
        return res.status(400).json({ message: "Tracking number required" });
      }

      const result = await resolvePublicTrack(office.id, raw);
      if (!result) {
        return res.status(404).json({ message: "No booking or shipment found with this number" });
      }
      res.json(result);
    } catch (error) {
      console.error("Error in office track:", error);
      res.status(500).json({ message: "Failed to track" });
    }
  });

  // Guest / public: booking request detail by request number (scoped to office)
  app.get("/api/public/office/:slug/booking-request/:requestNumber", async (req, res) => {
    try {
      const { slug, requestNumber: rawParam } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const request = await storage.getBookingRequestByOfficeAndRequestNumber(
        office.id,
        decodeURIComponent(rawParam || "")
      );
      if (!request) {
        return res.status(404).json({ message: "Booking not found" });
      }
      let shipment = null;
      if (request.convertedShipmentId) {
        shipment = await storage.getShipment(request.convertedShipmentId);
      }
      const tracking = trackingFromBookingRequest(request, shipment);
      res.json({ request, shipment, tracking });
    } catch (error) {
      console.error("Error fetching public booking request:", error);
      res.status(500).json({ message: "Failed to load booking" });
    }
  });

  // ==========================================
  // Customer Portal Auth & API Routes
  // ==========================================

  const customerRegisterSchema = z.object({
    name: z.string().min(1, "Name is required"),
    phone: z.string().min(10, "Valid phone number required"),
    email: z.string().email().optional().or(z.literal("")),
    password: z.string().min(6, "Password must be at least 6 characters").optional(),
    otp: z.string().optional(),
    accountType: z.enum(["individual", "business"]).optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    companyName: z.string().trim().max(255).optional(),
    storeName: z.string().trim().max(255).optional(),
    storeType: businessStoreTypeSchema.optional(),
    gstNumber: z.string().trim().max(20).optional(),
  });

  const customerLoginSchema = z.object({
    phone: z.string().optional(),
    email: z.string().email().optional(),
    password: z.string().min(1).optional(),
    otp: z.string().optional(),
    accountType: z.enum(["individual", "business"]).optional(),
  }).refine((data) => Boolean(data.phone?.trim() || data.email?.trim()), {
    message: "Enter your mobile number or email",
  });

  const customerOtpSendSchema = z.object({
    phone: z.string().min(10, "Valid phone number required"),
    purpose: z.enum(["login", "register", "auto"]).default("auto"),
  });

  const otpError = (res: Response, error: unknown) => {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: "Validation error", errors: error.errors });
    }
    const status = typeof (error as { status?: number })?.status === "number"
      ? (error as { status: number }).status
      : 500;
    return res.status(status).json({
      message: error instanceof Error ? error.message : "OTP request failed",
    });
  };

  const customerUpdateSchema = z.object({
    name: z.string().min(1).optional(),
    phone: z.string().min(10).optional(),
    email: z.string().email().optional().or(z.literal("")),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    defaultPickupLat: z.string().optional().nullable(),
    defaultPickupLng: z.string().optional().nullable(),
  });

  app.post("/api/public/office/:slug/customer/otp/send", async (req, res) => {
    try {
      const office = await storage.getOfficeBySlug(req.params.slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const validated = customerOtpSendSchema.parse(req.body);
      const result = await sendCustomerOtp({
        office,
        phone: validated.phone,
        purpose: validated.purpose,
      });
      res.json({
        success: true,
        phone: result.phone,
        purpose: result.purpose,
        expiresInSec: result.expiresInSec,
        channel: result.channel,
        ...(result.debugOtp ? { debugOtp: result.debugOtp } : {}),
      });
    } catch (error) {
      if (error instanceof z.ZodError || (error as { status?: number })?.status) {
        return otpError(res, error);
      }
      console.error("Error sending customer OTP:", error);
      return otpError(res, error);
    }
  });

  // Customer Register
  app.post("/api/public/office/:slug/customer/register", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const validated = customerRegisterSchema.parse(req.body);
      const phone = normalizeCustomerPhone(validated.phone);
      const accountType = validated.accountType === "business" ? "business" : "individual";
      let businessApplication: z.infer<typeof businessApplicationSchema> | null = null;

      if (accountType === "individual") {
        if (!validated.otp) {
          return res.status(400).json({ message: "Verify the OTP sent to your mobile number." });
        }
        await consumeCustomerOtp({
          officeId: office.id,
          phone,
          purpose: "register",
          otp: validated.otp,
        });
      } else if (!validated.password) {
        return res.status(400).json({ message: "Enter a password to create an XGoo Pro account." });
      } else if (!validated.email) {
        return res.status(400).json({ message: "XGoo Pro accounts need a work email." });
      } else {
        const application = businessApplicationSchema.safeParse({
          companyName: validated.companyName,
          storeName: validated.storeName,
          storeType: validated.storeType,
          gstNumber: validated.gstNumber,
          pickupAddress: validated.address,
          pickupCity: validated.city,
          pickupState: validated.state,
          pickupPincode: validated.pincode,
        });
        if (!application.success) {
          return res.status(400).json({
            message: application.error.errors[0]?.message || "Add your business name, store name, GST, and category.",
          });
        }
        businessApplication = application.data;
      }

      const existing = await storage.getCustomerUserByPhone(office.id, phone);
      if (existing) {
        return res.status(400).json({
          message: existing.accountType === "individual"
            ? "An XGoo Go account already exists for this mobile number. Sign in with OTP."
            : "An account with this phone number already exists. Please login instead.",
        });
      }

      if (validated.email) {
        const existingEmail = await storage.getCustomerUserByEmail(office.id, validated.email);
        if (existingEmail) {
          return res.status(400).json({ message: "An account with this email already exists." });
        }
      }

      const customerUser = accountType === "individual"
        ? await createOtpCustomerUser({
            officeId: office.id,
            name: validated.name,
            phone,
            email: validated.email || null,
            address: validated.address || null,
            city: validated.city || null,
            state: validated.state || null,
            pincode: validated.pincode || null,
          })
        : await storage.createCustomerUser({
            officeId: office.id,
            name: validated.name,
            phone,
            email: validated.email?.trim().toLowerCase() || null,
            passwordHash: await bcrypt.hash(validated.password!, 10),
            accountType: "business",
            address: validated.address || null,
            city: validated.city || null,
            state: validated.state || null,
            pincode: validated.pincode || null,
          });

      if (businessApplication) {
        await submitBusinessApplication(customerUser.id, businessApplication);
      }

      const session = await issueCustomerSession(customerUser);
      res.json(session);
    } catch (error) {
      if (error instanceof z.ZodError || (error as { status?: number })?.status) {
        return otpError(res, error);
      }
      console.error("Error registering customer:", error);
      res.status(500).json({ message: "Failed to register" });
    }
  });

  // Customer Login
  app.post("/api/public/office/:slug/customer/login", async (req, res) => {
    try {
      const { slug } = req.params;
      const office = await storage.getOfficeBySlug(slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }

      const validated = customerLoginSchema.parse(req.body);
      const email = validated.email?.trim().toLowerCase();
      const phone = validated.phone ? normalizeCustomerPhone(validated.phone) : "";
      const customerUser = email
        ? await storage.getCustomerUserByEmail(office.id, email)
          || await storage.getCustomerUserByEmail(office.id, validated.email!.trim())
        : (await storage.getCustomerUserByPhone(office.id, phone, "individual"))
          || (await storage.getCustomerUserByPhone(office.id, phone))
          || (validated.phone && phone !== validated.phone.trim()
            ? await storage.getCustomerUserByPhone(office.id, validated.phone.trim())
            : undefined)
          || (phone === PLAY_REVIEW_CUSTOMER_PHONE && validated.otp === PLAY_REVIEW_CUSTOMER_OTP
            ? await createOtpCustomerUser({
                officeId: office.id,
                name: "Google Play Reviewer",
                phone,
              })
            : undefined);
      if (!customerUser) {
        return res.status(401).json({
          message: email
            ? "No XGoo Pro account found for this email"
            : "No account found for this mobile number",
        });
      }

      const accountType = customerUser.accountType === "individual" ? "individual" : "business";
      if (validated.accountType === "business" && accountType !== "business") {
        return res.status(403).json({
          message: "This is an XGoo Go account. Sign in with your mobile number and OTP.",
        });
      }

      if (validated.otp) {
        if (!customerUser.phone) {
          return res.status(400).json({ message: "This account has no mobile number for OTP." });
        }
        await consumeCustomerOtp({
          officeId: office.id,
          phone: normalizeCustomerPhone(customerUser.phone),
          purpose: "login",
          otp: validated.otp,
        });
      } else if (validated.password) {
        if (accountType === "individual") {
          return res.status(400).json({
            message: "XGoo Go accounts sign in with the OTP sent to your mobile number.",
          });
        }
        const isValid = await bcrypt.compare(validated.password, customerUser.passwordHash);
        if (!isValid) {
          return res.status(401).json({ message: "Invalid email, phone number, or password" });
        }
      } else {
        return res.status(400).json({
          message: accountType === "individual"
            ? "Enter the OTP sent to your mobile number."
            : "Enter your password, or continue with Google.",
        });
      }

      let sessionUser = customerUser;
      if (validated.otp && validated.accountType !== "business") {
        if (accountType !== "individual" && !customerUser.googleId) {
          sessionUser =
            (await storage.updateCustomerUser(customerUser.id, { accountType: "individual" })) || customerUser;
        }
        sessionUser = { ...sessionUser, accountType: "individual" };
      }

      const session = await issueCustomerSession(sessionUser);
      res.json(session);
    } catch (error) {
      if (error instanceof z.ZodError || (error as { status?: number })?.status) {
        return otpError(res, error);
      }
      console.error("Error logging in customer:", error);
      res.status(500).json({ message: "Failed to login" });
    }
  });

  app.post("/api/public/office/:slug/customer/google", async (req, res) => {
    try {
      const office = await storage.getOfficeBySlug(req.params.slug);
      if (!office) {
        return res.status(404).json({ message: "Office not found" });
      }
      const authHeader = req.headers.authorization;
      const token =
        req.body.token ||
        (authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : null);
      if (!token) {
        return res.status(401).json({ message: "Google sign-in token missing. Try again." });
      }
      const session = await loginOrRegisterCustomerWithGoogle(office, token);
      res.json(session);
    } catch (error) {
      if (error instanceof z.ZodError || (error as { status?: number })?.status) {
        return otpError(res, error);
      }
      console.error("Error signing in customer with Google:", error);
      res.status(500).json({ message: "Failed to sign in with Google" });
    }
  });

  // Customer Logout
  app.post("/api/customer/logout", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const token = req.headers["x-customer-token"] as string;
      await storage.deleteCustomerSession(token);
      res.json({ success: true });
    } catch (error) {
      console.error("Error logging out:", error);
      res.status(500).json({ message: "Failed to logout" });
    }
  });

  // Get current customer user
  app.get("/api/customer/me", isCustomerAuthenticated, async (req: any, res) => {
    const { passwordHash: _, ...safeUser } = req.customerUser;
    res.json(safeUser);
  });

  app.get("/api/customer/referral", isCustomerAuthenticated, async (req: any, res) => {
    try {
      res.json(
        await getCustomerReferralDashboard({
          officeId: req.customerUser.officeId,
          customerUserId: req.customerUser.id,
        }),
      );
    } catch (error) {
      console.error("Error loading customer referral:", error);
      res.status(500).json({ message: "Failed to load referral program" });
    }
  });

  app.post("/api/customer/referral/join", isCustomerAuthenticated, async (req: any, res) => {
    try {
      await joinReferralProgram({
        officeId: req.customerUser.officeId,
        customerUserId: req.customerUser.id,
        name: req.customerUser.name,
      });
      res.json(
        await getCustomerReferralDashboard({
          officeId: req.customerUser.officeId,
          customerUserId: req.customerUser.id,
        }),
      );
    } catch (error) {
      console.error("Error joining referral program:", error);
      res.status(500).json({ message: "Failed to join the referral program" });
    }
  });

  app.patch("/api/customer/referral/bank", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const body = referralBankSchema.parse(req.body || {});
      await updateReferralBank(req.customerUser.officeId, req.customerUser.id, body);
      res.json(
        await getCustomerReferralDashboard({
          officeId: req.customerUser.officeId,
          customerUserId: req.customerUser.id,
        }),
      );
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to save bank details",
      });
    }
  });

  app.get("/api/customer/service-coverage", isCustomerAuthenticated, async (req: any, res) => {
    try {
      res.json(await evaluateCustomerCoverage(req.customerUser));
    } catch (error) {
      console.error("Error checking service coverage:", error);
      res.status(500).json({ message: "Failed to check service coverage" });
    }
  });

  app.post("/api/customer/service-coverage/location", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const body = z.object({
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        pincode: z.string().optional(),
        lat: optionalCoordSchema,
        lng: optionalCoordSchema,
      }).parse(req.body || {});
      const lat = parseCoord(body.lat);
      const lng = parseCoord(body.lng);
      let nextLat = lat == null ? null : String(lat);
      let nextLng = lng == null ? null : String(lng);
      if ((nextLat == null || nextLng == null) && body.pincode) {
        const coords = await geocodeIndianPincode(body.pincode);
        if (coords) {
          nextLat = String(coords.lat);
          nextLng = String(coords.lng);
        }
      }

      if (req.customerUser.accountType === "business") {
        await updateBusinessProfile(req.customerUser.id, {
          ...(body.address != null ? { pickupAddress: body.address } : {}),
          pickupCity: body.city ?? null,
          pickupState: body.state ?? null,
          pickupPincode: body.pincode ?? null,
          pickupLat: nextLat,
          pickupLng: nextLng,
        });
      } else {
        await storage.updateCustomerUser(req.customerUser.id, {
          address: body.address,
          city: body.city,
          state: body.state,
          pincode: body.pincode,
          defaultPickupLat: nextLat,
          defaultPickupLng: nextLng,
        });
      }

      const user = await storage.getCustomerUser(req.customerUser.id);
      res.json(await evaluateCustomerCoverage(user || req.customerUser));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error saving pickup location for coverage:", error);
      res.status(500).json({ message: "Failed to save pickup location" });
    }
  });

  // Update customer profile
  app.patch("/api/customer/me", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = customerUpdateSchema.parse(req.body);
      const updated = await storage.updateCustomerUser(req.customerUser.id, validated as any);
      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }
      const { passwordHash: _, ...safeUser } = updated;
      res.json(safeUser);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating profile:", error);
      res.status(500).json({ message: "Failed to update profile" });
    }
  });

  app.patch("/api/customer/password", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = z.object({
        currentPassword: z.string().min(1, "Current password is required"),
        newPassword: z.string().min(8, "New password must be at least 8 characters"),
      }).parse(req.body);
      const matches = await bcrypt.compare(
        validated.currentPassword,
        req.customerUser.passwordHash,
      );
      if (!matches) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }
      if (validated.currentPassword === validated.newPassword) {
        return res.status(400).json({ message: "Choose a different new password" });
      }
      await storage.updateCustomerUser(req.customerUser.id, {
        passwordHash: await bcrypt.hash(validated.newPassword, 10),
      });
      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error changing customer password:", error);
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  app.post("/api/customer/push-token", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = z.object({
        token: z.string().min(10),
        platform: z.enum(["android", "ios"]),
      }).parse(req.body);
      const saved = await storage.upsertCustomerPushToken(
        req.customerUser.id,
        validated.token,
        validated.platform,
      );
      res.json(saved);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error registering customer push token:", error);
      res.status(500).json({ message: "Failed to register notifications" });
    }
  });

  app.get("/api/customer/notifications", isCustomerAuthenticated, async (req: any, res) => {
    try {
      res.json(await storage.getCustomerNotifications(req.customerUser.id));
    } catch (error) {
      console.error("Error fetching customer notifications:", error);
      res.status(500).json({ message: "Failed to load notifications" });
    }
  });

  app.patch("/api/customer/notifications/read", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = z.object({ id: z.string().uuid().optional() }).parse(req.body || {});
      await storage.markCustomerNotificationsRead(
        req.customerUser.id,
        validated.id,
      );
      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error marking customer notifications read:", error);
      res.status(500).json({ message: "Failed to update notifications" });
    }
  });

  const customerAddressSchema = z.object({
    label: z.string().min(1, "Label is required"),
    name: z.string().min(1, "Name is required"),
    phone: z.string().min(10, "Valid phone required"),
    address: z.string().min(1, "Address is required"),
    city: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    lat: z.string().optional().nullable(),
    lng: z.string().optional().nullable(),
    addressType: z.enum(["sender", "receiver"]).default("sender"),
    isDefault: z.boolean().optional(),
  });

  app.get("/api/customer/addresses", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const addresses = await storage.getCustomerAddresses(req.customerUser.id);
      res.json(addresses);
    } catch (error) {
      console.error("Error fetching addresses:", error);
      res.status(500).json({ message: "Failed to fetch addresses" });
    }
  });

  app.post("/api/customer/addresses", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = customerAddressSchema.parse(req.body);
      const created = await storage.createCustomerAddress({
        ...validated,
        customerUserId: req.customerUser.id,
      });
      res.json(created);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating address:", error);
      res.status(500).json({ message: "Failed to save address" });
    }
  });

  app.patch("/api/customer/addresses/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = customerAddressSchema.partial().parse(req.body);
      const updated = await storage.updateCustomerAddress(req.params.id, req.customerUser.id, validated);
      if (!updated) {
        return res.status(404).json({ message: "Address not found" });
      }
      res.json(updated);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating address:", error);
      res.status(500).json({ message: "Failed to update address" });
    }
  });

  app.delete("/api/customer/addresses/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const deleted = await storage.deleteCustomerAddress(req.params.id, req.customerUser.id);
      if (!deleted) {
        return res.status(404).json({ message: "Address not found" });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting address:", error);
      res.status(500).json({ message: "Failed to delete address" });
    }
  });

  // Get customer's booking requests
  app.get("/api/customer/bookings", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const requests = await storage.getBookingRequestsByCustomerUser(req.customerUser.id, {
        officeId: req.customerUser.officeId,
        phone: req.customerUser.phone,
      });
      const enriched = await Promise.all(
        requests.map(async (request) => {
          const shipment = await storage.getShipmentForBookingRequest(request);
          return {
            ...request,
            tracking: buildCustomerTrackingSummary(request, shipment),
          };
        }),
      );
      res.json(enriched);
    } catch (error) {
      console.error("Error fetching customer bookings:", error);
      res.status(500).json({ message: "Failed to fetch bookings" });
    }
  });

  // Get customer's booking request with shipment tracking info
  app.get("/api/customer/bookings/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      let request =
        (await storage.getBookingRequest(id)) ||
        (await storage.getBookingRequestByShipmentId(id));
      if (!request || !customerOwnsBookingRequest(request, req.customerUser)) {
        return res.status(404).json({ message: "Booking not found" });
      }
      if (!request.customerUserId) {
        await db
          .update(bookingRequests)
          .set({ customerUserId: req.customerUser.id })
          .where(eq(bookingRequests.id, request.id));
        request = { ...request, customerUserId: req.customerUser.id };
      }

      const shipment = await storage.getShipmentForBookingRequest(request);
      const tracking = trackingFromBookingRequest(request, shipment);
      res.json({ request, shipment, tracking });
    } catch (error) {
      console.error("Error fetching booking detail:", error);
      res.status(500).json({ message: "Failed to fetch booking" });
    }
  });

  // Customer submits a new booking (authenticated)
  app.post("/api/customer/bookings", isCustomerAuthenticated, async (req: any, res) => {
    try {
      const validated = parseBookingRequestBody(req.body);
      const pickupData = {
        pickupLat: req.body.pickupLat || null,
        pickupLng: req.body.pickupLng || null,
        pickupLocationName: req.body.pickupLocationName || null,
        pickupDate: req.body.pickupDate || null,
        pickupTimeSlot: req.body.pickupTimeSlot || null,
      };
      const lockedHub = await resolveLockedHubForOffice(
        req.customerUser.officeId,
        readRequestedHubBranchId(req.body),
      );
      if (
        !lockedHub &&
        await respondIfOutsideServiceArea(res, req.customerUser.officeId, {
          lat: pickupData.pickupLat,
          lng: pickupData.pickupLng,
          pincode: validated.senderPincode,
        })
      ) {
        return;
      }

      const branchId = lockedHub?.id ?? await resolveBranchIdForBooking(req.customerUser.officeId, {
        ...validated,
        ...pickupData,
      });
      const clientSource = String(req.headers["x-xgoo-client"] || "");
      const bodySource = String((req.body as { source?: string })?.source || "");
      const storeDrop = lockedHub && isStoreCounterDropIn(req.body, bodySource);
      const source = lockedHub
        ? storeDrop
          ? "hub_counter_drop"
          : "hub_qr"
        : clientSource === "mobile_android" || clientSource === "mobile_ios"
          ? clientSource
          : "customer_portal";

      const referral = await resolveReferralAttribution({
        officeId: req.customerUser.officeId,
        customerUserId: req.customerUser.id,
        senderPhone: validated.senderPhone,
        referralCode: typeof req.body?.referralCode === "string" ? req.body.referralCode : null,
      });
      const request = await storage.createBookingRequest({
        ...validated,
        ...pickupData,
        officeId: req.customerUser.officeId,
        branchId,
        customerUserId: req.customerUser.id,
        referralCode: referral.referralCode,
        referredByPartnerId: referral.referredByPartnerId,
        source,
        status: "pending",
      });
      await saveBookingIntake(request, req.body, storeDrop ? "store_drop" : "doorstep_pickup");
      triggerCustomerNotification(
        req.customerUser.id,
        "Booking request received",
        `Request #${request.requestNumber} was submitted successfully. XGoo will review it shortly.`,
        "booking_created",
        { bookingRequestId: request.id, requestNumber: request.requestNumber },
      );

      const [office] = await db
        .select()
        .from(offices)
        .where(eq(offices.id, req.customerUser.officeId))
        .limit(1);
      if (office) {
        triggerBookingRequestWhatsApp(
          (office as { whatsappSettings?: unknown }).whatsappSettings,
          request,
        );
      }
      if (!storeDrop) {
        void assignPickupJob(request).catch((error) => {
          console.error("Pickup assign failed:", error);
        });
      }

      res.json({
        success: true,
        id: request.id,
        requestNumber: request.requestNumber,
        message: "Your booking request has been submitted.",
        ...bookingWhatsAppExtras(
          (office as { whatsappSettings?: unknown }).whatsappSettings,
          request.requestNumber,
        ),
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = httpStatusFromError(error);
      if (status >= 500) console.error("Error creating customer booking:", error);
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to submit booking",
      });
    }
  });

  function requireBusinessCustomer(req: any, res: Response): boolean {
    if (req.customerUser?.accountType !== "business") {
      res.status(403).json({ message: "This area is for XGoo Pro accounts." });
      return false;
    }
    return true;
  }

  async function requireApprovedBusiness(req: any, res: Response): Promise<boolean> {
    if (!requireBusinessCustomer(req, res)) return false;
    const profile = await getBusinessProfileDto(req.customerUser.id);
    if (!isBusinessVerified(profile)) {
      res.status(403).json({
        message: "XGoo Command must verify this business before you can use Pro.",
        verificationStatus: profile.verificationStatus,
      });
      return false;
    }
    return true;
  }

  function parseJobDate(value: unknown): string {
    const raw = String(value || todayIsoDate());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      throw Object.assign(new Error("Use a date in YYYY-MM-DD format."), { status: 400 });
    }
    return raw;
  }

  app.get("/api/customer/business/profile", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!requireBusinessCustomer(req, res)) return;
      res.json(await getBusinessProfileDto(req.customerUser.id));
    } catch (error) {
      console.error("Error fetching business profile:", error);
      res.status(500).json({ message: "Failed to load business profile" });
    }
  });

  app.patch("/api/customer/business/profile", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!requireBusinessCustomer(req, res)) return;
      const patch = businessProfilePatchSchema.parse(req.body || {});
      res.json(await updateBusinessProfile(req.customerUser.id, patch));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating business profile:", error);
      res.status(500).json({ message: "Failed to save business profile" });
    }
  });

  app.post(
    "/api/customer/business/logo",
    isCustomerAuthenticated,
    upload.single("logo"),
    async (req: any, res) => {
      try {
        if (!requireBusinessCustomer(req, res)) return;
        const file = req.file as Express.Multer.File | undefined;
        if (!file) {
          return res.status(400).json({ message: "Choose a store logo image to upload." });
        }
        if (!String(file.mimetype || "").startsWith("image/")) {
          return res.status(400).json({ message: "Upload a JPG, PNG, or WebP image." });
        }
        const logoUrl = `/objects/${file.filename}`;
        res.json(await updateBusinessProfile(req.customerUser.id, { logoUrl }));
      } catch (error) {
        console.error("Error uploading store logo:", error);
        res.status(500).json({ message: "Failed to upload store logo" });
      }
    },
  );

  app.post("/api/customer/business/application", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!requireBusinessCustomer(req, res)) return;
      const application = businessApplicationSchema.parse(req.body || {});
      res.json(await submitBusinessApplication(req.customerUser.id, application));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: error.errors[0]?.message || "Validation error",
          errors: error.errors,
        });
      }
      console.error("Error submitting Pro application:", error);
      res.status(500).json({ message: "Failed to submit business details" });
    }
  });

  app.get("/api/customer/business/destinations", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      res.json(await listBusinessDestinations(req.customerUser.id));
    } catch (error) {
      console.error("Error listing destinations:", error);
      res.status(500).json({ message: "Failed to load destinations" });
    }
  });

  app.post("/api/customer/business/destinations", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const input = businessDestinationSchema.parse(req.body || {});
      res.json(await createBusinessDestination(req.customerUser.id, input));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error creating destination:", error);
      res.status(500).json({ message: "Failed to save destination" });
    }
  });

  app.patch("/api/customer/business/destinations/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const patch = businessDestinationSchema.partial().parse(req.body || {});
      const updated = await updateBusinessDestination(req.customerUser.id, req.params.id, patch);
      if (!updated) return res.status(404).json({ message: "Destination not found" });
      res.json(updated);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      console.error("Error updating destination:", error);
      res.status(500).json({ message: "Failed to update destination" });
    }
  });

  app.delete("/api/customer/business/destinations/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const deleted = await deleteBusinessDestination(req.customerUser.id, req.params.id);
      if (!deleted) return res.status(404).json({ message: "Destination not found" });
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting destination:", error);
      res.status(500).json({ message: "Failed to delete destination" });
    }
  });

  app.get("/api/customer/business/orders", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      res.json(await listBusinessOrders(req.customerUser.id));
    } catch (error) {
      console.error("Error listing store orders:", error);
      res.status(500).json({ message: "Failed to load orders" });
    }
  });

  app.post("/api/customer/business/orders", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      if (await respondIfCustomerOutsideServiceArea(res, req.customerUser)) return;
      const input = businessOrderSchema.parse(req.body || {});
      res.json(await createBusinessOrder(req.customerUser.id, input));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Validation error" });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to save order",
      });
    }
  });

  app.post("/api/customer/business/orders/:id/pickup", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      if (await respondIfCustomerOutsideServiceArea(res, req.customerUser)) return;
      const date = parseJobDate((req.body as { date?: string })?.date);
      res.json(await queueBusinessOrderForPickup(req.customerUser.id, req.params.id, date));
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to queue pickup",
      });
    }
  });

  app.post("/api/customer/business/orders/:id/cancel", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      res.json(await cancelBusinessOrder(req.customerUser.id, req.params.id));
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to cancel order",
      });
    }
  });

  app.get("/api/customer/business/bills", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      res.json(await listBusinessBills(req.customerUser));
    } catch (error) {
      console.error("Error listing store bills:", error);
      res.status(500).json({ message: "Failed to load bills" });
    }
  });

  app.post("/api/customer/business/bills/settle", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const input = businessSettleBillsSchema.parse(req.body || {});
      res.json(await settleBusinessBills(req.customerUser, input));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Validation error" });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to settle bills",
      });
    }
  });

  app.get("/api/customer/business/today", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const date = parseJobDate(req.query.date);
      const scopeRaw = String(req.query.scope || "today");
      const scope =
        scopeRaw === "previous" || scopeRaw === "all" ? scopeRaw : "today";
      res.json(await getBusinessToday(req.customerUser.id, date, scope));
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      if (status !== 500) {
        return res.status(status).json({ message: error instanceof Error ? error.message : "Request failed" });
      }
      console.error("Error loading today list:", error);
      res.status(500).json({ message: "Failed to load today's list" });
    }
  });

  app.post("/api/customer/business/today/jobs", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      if (await respondIfCustomerOutsideServiceArea(res, req.customerUser)) return;
      const input = businessAddTodayJobSchema.parse(req.body || {});
      const date = parseJobDate((req.body as { date?: string })?.date);
      res.json(
        await addBusinessTodayJob(req.customerUser.id, date, {
          destinationId: input.destinationId,
          newCustomer: input.newCustomer,
          saveCustomer: input.saveCustomer,
          weight: input.weight,
          numberOfPieces: input.numberOfPieces,
          contentDescription: input.contentDescription,
        }),
      );
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to add pickup",
      });
    }
  });

  app.patch("/api/customer/business/today/jobs/:id", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      const patch = businessDailyJobPatchSchema.parse(req.body || {});
      res.json(await patchBusinessTodayJob(req.customerUser.id, req.params.id, patch));
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      res.status(status).json({
        message: error instanceof Error ? error.message : "Failed to update pickup",
      });
    }
  });

  app.post("/api/customer/business/today/confirm", isCustomerAuthenticated, async (req: any, res) => {
    try {
      if (!(await requireApprovedBusiness(req, res))) return;
      if (await respondIfCustomerOutsideServiceArea(res, req.customerUser)) return;
      const date = parseJobDate((req.body as { date?: string })?.date);
      const result = await confirmBusinessToday(
        req.customerUser,
        date,
        async (officeId, body) =>
          (await resolveBranchIdForBooking(officeId, body)) || null,
      );
      res.json(result);
    } catch (error) {
      const status = typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 500;
      if (status !== 500) {
        return res.status(status).json({ message: error instanceof Error ? error.message : "Request failed" });
      }
      console.error("Error confirming daily pickups:", error);
      res.status(500).json({ message: "Failed to confirm today's pickups" });
    }
  });

  // === AI ENDPOINTS ===
  const openaiApiKey = resolveOpenAiApiKey();
  const openaiBaseUrlRaw = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim();
  const openaiBaseUrl =
    openaiBaseUrlRaw && openaiBaseUrlRaw.length > 0 ? openaiBaseUrlRaw : undefined;

  const aiOpenai = new OpenAI({
    apiKey: openaiApiKey || "sk-missing-configure-env",
    baseURL: openaiBaseUrl,
  });

  /** OpenAI Node SDK: details are often on `error.error.message` / `error.code`, not only `error.message`. */
  function openAiErrMessage(err: unknown): string {
    if (!err || typeof err !== "object") return String(err);
    const e = err as Record<string, unknown> & {
      error?: { message?: string; code?: string };
      code?: string;
      response?: { data?: { error?: { message?: string; code?: string } } };
      message?: string;
    };
    const apiInner = e.error;
    if (apiInner && typeof apiInner === "object") {
      const m = (apiInner as { message?: string }).message;
      if (typeof m === "string" && m.length) return m;
    }
    const fromAxios = e.response?.data?.error?.message;
    if (typeof fromAxios === "string" && fromAxios.length) return fromAxios;
    if (typeof e.message === "string" && e.message.length) return e.message;
    return "Unknown error";
  }

  function openAiErrCode(err: unknown): string | undefined {
    if (!err || typeof err !== "object") return undefined;
    const e = err as { code?: string; error?: { code?: string } };
    return e.code || e.error?.code;
  }

  /** Vision models sometimes wrap JSON in markdown; json_object mode can error on some accounts. */
  function parseJsonFromChatContent(raw: string | null | undefined): Record<string, unknown> {
    const text = (raw || "").trim();
    if (!text) return {};
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1].trim() : text;
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    const slice =
      start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
    try {
      return JSON.parse(slice) as Record<string, unknown>;
    } catch {
      return {};
    }
  }


  // AI Section Fill - Parse natural language description for a specific form section (multilingual)
  app.post("/api/ai/section-fill", async (req, res) => {
    try {
      const { section, description, customers, partners } = req.body;
      if (!description || !section) {
        return res.status(400).json({ message: "Section and description are required" });
      }
      if (typeof description !== "string" || description.length > 1000) {
        return res.status(400).json({ message: "Description too long (max 1000 chars)" });
      }

      const validSections = ["sender", "receiver", "package", "service"];
      if (!validSections.includes(section)) {
        return res.status(400).json({ message: "Invalid section. Must be: sender, receiver, package, or service" });
      }

      const sectionFieldMap: Record<string, string> = {
        sender: `Extract sender/shipper details. Return JSON with ONLY fields you can extract:
{ "senderName": string, "senderPhone": string (10-digit Indian number), "senderAddress": string, "senderCity": string, "senderState": string, "senderPincode": string (6-digit), "customerId": string }
${customers?.length ? `Known customers: ${customers.map((c: any) => `${c.name} (${c.phone}, ID: ${c.id})`).join(", ")}. If the description matches a known customer, include their customerId.` : ""}`,

        receiver: `Extract receiver/destination details. Return JSON with ONLY fields you can extract:
{ "receiverName": string, "receiverPhone": string (10-digit Indian number), "receiverAddress": string, "receiverCity": string, "receiverState": string, "receiverPincode": string (6-digit) }
For Indian cities, infer the state if possible. Try to infer pincode from well-known areas.`,

        package: `Extract package/parcel details. Return JSON with ONLY fields you can extract:
{ "weight": string (in kg), "length": string (in cm), "width": string (in cm), "height": string (in cm), "numberOfPieces": string, "contentDescription": string, "declaredValue": string (in INR) }
Common conversions: 1 pound ≈ 0.45 kg, 1 inch ≈ 2.54 cm. Parse colloquial measurements.`,

        service: `Extract service/shipping preference details. Return JSON with ONLY fields you can extract:
{ "serviceType": "air" | "surface", "courierPartnerId": string, "paymentMode": "cash" | "upi" | "bank_transfer" | "credit", "awbNumber": string }
Default "surface" unless express/urgent/air/fast mentioned. "COD" or "cash on delivery" = "cash".
${partners?.length ? `Available courier partners: ${partners.map((p: any) => `${p.name} (${p.code}, ID: ${p.id})`).join(", ")}. Match partner by name/code if mentioned.` : ""}`,
      };

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a multilingual courier booking assistant for Indian courier offices. You understand ALL languages including Hindi, Tamil, Telugu, Bengali, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu, English, and mixed-language input (Hinglish etc.).

${sectionFieldMap[section]}

IMPORTANT RULES:
1. The user may type in ANY language or mix of languages. Understand their intent regardless of language.
2. Always return field VALUES in English (names can be in the original script if that's clearly the person's name).
3. Phone numbers should be 10-digit Indian format.
4. Return ONLY a JSON object with the fields you could extract. Omit fields you're unsure about.
5. Do NOT wrap the response in markdown.`
          },
          { role: "user", content: description }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 300,
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(parsed);
    } catch (error) {
      console.error("AI section fill error:", error);
      res.status(500).json({ message: "AI processing failed" });
    }
  });

  // AI Smart Fill - Parse natural language booking description into form fields
  app.post("/api/ai/smart-fill", async (req, res) => {
    try {
      const { description, customers, partners } = req.body;
      if (!description) {
        return res.status(400).json({ message: "Description is required" });
      }

      const customerList = (customers || []).map((c: any) => `${c.name} (${c.phone})`).join(", ");
      const partnerList = (partners || []).map((p: any) => `${p.name} (${p.code}) - Air: ₹${p.baseRateAir}+₹${p.ratePerKgAir}/kg, Surface: ₹${p.baseRateSurface}+₹${p.ratePerKgSurface}/kg`).join("\n");

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a courier booking assistant for an Indian courier office. Parse the user's natural language booking description and extract structured data. Return a JSON object with ONLY the fields you can extract (omit unknown fields):
{
  "senderName": string,
  "senderPhone": string,
  "senderAddress": string,
  "senderCity": string,
  "senderState": string,
  "senderPincode": string,
  "receiverName": string,
  "receiverPhone": string,
  "receiverAddress": string,
  "receiverCity": string,
  "receiverState": string,
  "receiverPincode": string,
  "weight": string (in kg),
  "length": string (in cm),
  "width": string (in cm),
  "height": string (in cm),
  "numberOfPieces": string,
  "contentDescription": string,
  "declaredValue": string,
  "serviceType": "air" | "surface",
  "courierPartnerId": string (match from available partners if mentioned),
  "customerId": string (match from available customers if mentioned),
  "notes": string
}

Available customers: ${customerList || "None"}
Available courier partners:\n${partnerList || "None"}

Important: Only include fields you're confident about. For Indian cities, infer state and approximate pincode if possible. Default serviceType to "surface" unless air/express/urgent is mentioned.`
          },
          { role: "user", content: description }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 500,
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(parsed);
    } catch (error) {
      console.error("AI smart fill error:", error);
      res.status(500).json({ message: "AI processing failed" });
    }
  });

  // AI Package Measurement - Analyze photo to estimate package dimensions
  app.post("/api/ai/measure-package", async (req, res) => {
    try {
      const { imageBase64 } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ message: "Image data is required" });
      }

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a package measurement assistant. Analyze the photo of a package/parcel and estimate its dimensions. Return a JSON object:
{
  "length": number (in cm, estimated),
  "width": number (in cm, estimated),
  "height": number (in cm, estimated),
  "estimatedWeight": number (in kg, rough estimate based on apparent size and typical package density),
  "contentDescription": string (brief description of what the package appears to contain or its type, e.g., "cardboard box", "envelope", "bubble wrap package"),
  "confidence": "low" | "medium" | "high"
}

Use visual cues like nearby objects for scale reference. If there's a reference object visible (phone, hand, pen, ruler), use it for more accurate estimates. Provide your best estimates even if uncertain. All measurements should be reasonable for courier packages (typically 5-150 cm per side, 0.1-50 kg).`
          },
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: { url: `data:image/jpeg;base64,${imageBase64}` }
              },
              { type: "text", text: "Please measure this package and estimate its dimensions and weight." }
            ]
          }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 300,
      });

      const measurements = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(measurements);
    } catch (error) {
      console.error("AI measure package error:", error);
      res.status(500).json({ message: "AI measurement failed" });
    }
  });

  // AI: Scan package / label photos — OCR addresses + infer parcel details (vision)
  app.post("/api/ai/scan-package-photos", isAuthenticated, async (req, res) => {
    try {
      if (!openaiApiKey) {
        return res.status(503).json({
          message:
            "OpenAI API key is not set. Add AI_INTEGRATIONS_OPENAI_API_KEY=sk-... or OPENAI_API_KEY=sk-... to your .env file and restart the dev server (npm run dev).",
        });
      }

      const { images, customers, partners } = req.body;
      if (!Array.isArray(images) || images.length === 0) {
        return res.status(400).json({ message: "Provide at least one image (images[])" });
      }
      if (images.length > 5) {
        return res.status(400).json({ message: "Maximum 5 images per scan" });
      }

      const dataUrls: string[] = [];
      for (const img of images) {
        if (typeof img !== "string" || !img.trim()) {
          return res.status(400).json({ message: "Each image must be a non-empty base64 or data URL string" });
        }
        const s = img.trim();
        if (s.startsWith("data:image/")) dataUrls.push(s);
        else dataUrls.push(`data:image/jpeg;base64,${s}`);
      }

      const customerList = (customers || [])
        .map((c: any) => `${c.name} (${c.phone}) ID:${c.id}`)
        .join("; ");
      const partnerList = (partners || [])
        .map((p: any) => `${p.name} (${p.code}) ID:${p.id}`)
        .join("; ");

      const systemPrompt = `You are an expert at reading courier/shipping photos for Indian courier offices.

The user may provide one or more photos showing:
- Printed shipping labels, waybills, or AWB stickers (read FROM/Sender vs TO/Receiver/Courier blocks)
- Handwritten addresses on parcels or envelopes
- The package itself (estimate size/weight if no label)

Return ONE JSON object with ONLY fields you can confidently extract. Use English for values; preserve person/place names in original script if clearly visible.

Schema (omit unknown fields):
{
  "senderName": string,
  "senderPhone": string (10-digit Indian mobile, no country code),
  "senderAddress": string,
  "senderCity": string,
  "senderState": string,
  "senderPincode": string (6 digits),
  "receiverName": string,
  "receiverPhone": string (10-digit Indian mobile),
  "receiverAddress": string,
  "receiverCity": string,
  "receiverState": string,
  "receiverPincode": string (6 digits),
  "weight": string (kg),
  "length": string (cm),
  "width": string (cm),
  "height": string (cm),
  "numberOfPieces": string,
  "contentDescription": string,
  "declaredValue": string (INR),
  "serviceType": "air" | "surface",
  "paymentMode": "cash" | "upi" | "bank_transfer" | "credit",
  "awbNumber": string,
  "customerId": string (must match a listed customer ID if the sender clearly matches),
  "courierPartnerId": string (must match a listed partner ID if logo/name/code visible),
  "scanNotes": string (brief: what you read from which image, or uncertainties)
}

Rules:
- Distinguish sender FROM vs receiver TO using label layout, arrows, or "Ship To" / "Deliver To" / "From".
- If only one full address is visible, assign to the side that fits (e.g. label "To" → receiver).
- Infer Indian state from city when reasonable. Normalize phones to 10 digits.
- Default serviceType to "surface" unless "express", "air", or "overnight" is visible.
- COD on label often implies paymentMode "cash".

Known customers (match sender if plausible): ${customerList || "None"}
Known courier partners (match if logo/text visible): ${partnerList || "None"}`;

      const userContent: Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      > = [
        {
          type: "text",
          text: "Read all images together. Extract booking fields for creating a shipment. Return JSON only.",
        },
      ];
      for (const url of dataUrls) {
        userContent.push({
          type: "image_url",
          image_url: { url },
        });
      }

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        max_completion_tokens: 900,
      });

      const content = response.choices[0]?.message?.content;
      const parsed = parseJsonFromChatContent(content);
      res.json(parsed);
    } catch (error: unknown) {
      console.error("AI scan package photos error:", error);
      const code = openAiErrCode(error);
      let msg = openAiErrMessage(error);
      let httpStatus = 500;

      if (code === "insufficient_quota" || /insufficient_quota|exceeded your current quota|billing/i.test(msg)) {
        httpStatus = 402;
        msg =
          "OpenAI quota or billing limit reached. Add credits or a payment method at https://platform.openai.com/account/billing (Usage limits / Payment methods), then try again.";
      } else if (/invalid.?api|incorrect api key|invalid_api_key|^401\b/i.test(msg) || code === "invalid_api_key") {
        msg =
          "OpenAI rejected the API key. Set AI_INTEGRATIONS_OPENAI_API_KEY or OPENAI_API_KEY in .env, save, and restart the server.";
        httpStatus = 401;
      } else if (code === "rate_limit_exceeded" || /rate.?limit/i.test(msg)) {
        httpStatus = 429;
        msg = msg || "OpenAI rate limit exceeded. Wait a minute and try again.";
      } else if (msg.includes("Invalid image")) {
        /* keep msg */
      } else if (!msg || msg === "Unknown error") {
        msg = "AI scan failed. Check server logs, OpenAI key, and billing.";
      }
      res.status(httpStatus).json({ message: msg, code: code || undefined });
    }
  });

  // AI Courier Recommendation - Suggest best courier partner
  app.post("/api/ai/recommend-courier", async (req, res) => {
    try {
      const { senderCity, receiverCity, weight, serviceType, contentDescription, partners } = req.body;
      if (!partners || partners.length === 0) {
        return res.status(400).json({ message: "No courier partners available" });
      }

      const partnerDetails = partners.map((p: any) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        airRate: `Base ₹${p.baseRateAir} + ₹${p.ratePerKgAir}/kg`,
        surfaceRate: `Base ₹${p.baseRateSurface} + ₹${p.ratePerKgSurface}/kg`,
      }));

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a courier recommendation engine for Indian courier offices. Based on the shipment details, recommend the best courier partner. Return JSON:
{
  "recommendedPartnerId": string,
  "reason": string (brief, 1-2 sentences why this partner is best),
  "estimatedCost": number (approximate cost in INR),
  "alternativePartnerId": string | null,
  "alternativeReason": string | null
}

Consider: price (most important for surface), speed (most important for air), and typical Indian courier strengths:
- DTDC: Good for domestic, affordable surface
- FedEx: International, premium
- Blue Dart: Fast air, reliable
- Delhivery: E-commerce friendly, wide coverage
- Professional Courier: Budget-friendly
Match by code/name if recognized.`
          },
          {
            role: "user",
            content: `Shipment: ${senderCity || "Unknown"} → ${receiverCity || "Unknown"}, Weight: ${weight || "Unknown"}kg, Service: ${serviceType || "surface"}, Contents: ${contentDescription || "General"}\n\nAvailable partners: ${JSON.stringify(partnerDetails)}`
          }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 300,
      });

      const recommendation = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(recommendation);
    } catch (error) {
      console.error("AI recommend courier error:", error);
      res.status(500).json({ message: "AI recommendation failed" });
    }
  });

  // AI Section Fill for customer portal (public, no auth, multilingual)
  app.post("/api/public/ai/section-fill", async (req, res) => {
    try {
      const { section, description, senderName, senderPhone, senderAddress } = req.body;
      if (!description || !section) {
        return res.status(400).json({ message: "Section and description are required" });
      }
      if (typeof description !== "string" || description.length > 1000) {
        return res.status(400).json({ message: "Description too long (max 1000 chars)" });
      }

      const validSections = ["sender", "receiver", "package", "service"];
      if (!validSections.includes(section)) {
        return res.status(400).json({ message: "Invalid section" });
      }

      const sectionFieldMap: Record<string, string> = {
        sender: `Extract sender/shipper details. Return JSON with ONLY fields you can extract:
{ "senderName": string, "senderPhone": string (10-digit Indian number), "senderEmail": string, "senderAddress": string, "senderCity": string, "senderState": string, "senderPincode": string (6-digit) }
${senderName ? `Current sender: ${senderName} (${senderPhone}), address: ${senderAddress}. Update only fields the user mentions.` : ""}`,

        receiver: `Extract receiver/destination details. Return JSON with ONLY fields you can extract:
{ "receiverName": string, "receiverPhone": string (10-digit Indian number), "receiverAddress": string, "receiverCity": string, "receiverState": string, "receiverPincode": string (6-digit) }
For Indian cities, infer the state if possible. Try to infer pincode from well-known areas.`,

        package: `Extract package/parcel details. Return JSON with ONLY fields you can extract:
{ "weight": string (in kg), "numberOfPieces": string, "contentDescription": string, "declaredValue": string (in INR) }
Common conversions: 1 pound ≈ 0.45 kg. Parse colloquial measurements like "paanch kilo" = 5 kg.`,

        service: `Extract service/shipping preference details. Return JSON with ONLY fields you can extract:
{ "serviceType": "air" | "surface", "courierPreference": string, "notes": string }
Default "surface" unless express/urgent/air/fast mentioned.`,
      };

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a multilingual courier booking assistant. You understand ALL languages including Hindi, Tamil, Telugu, Bengali, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu, English, and mixed-language input (Hinglish etc.).

${sectionFieldMap[section]}

IMPORTANT RULES:
1. The user may type in ANY language or mix of languages. Understand their intent regardless of language.
2. Always return field VALUES in English (names can be in the original script if that's clearly the person's name).
3. Phone numbers should be 10-digit Indian format.
4. Return ONLY a JSON object with the fields you could extract. Omit fields you're unsure about.`
          },
          { role: "user", content: description }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 300,
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(parsed);
    } catch (error) {
      console.error("AI section fill (public) error:", error);
      res.status(500).json({ message: "AI processing failed" });
    }
  });

  // AI Smart Fill for customer portal (public, no auth)
  app.post("/api/public/ai/smart-fill", async (req, res) => {
    try {
      const { description, senderName, senderPhone, senderAddress } = req.body;
      if (!description) {
        return res.status(400).json({ message: "Description is required" });
      }
      if (typeof description !== "string" || description.length > 1000) {
        return res.status(400).json({ message: "Description too long (max 1000 chars)" });
      }

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a courier booking assistant helping a customer book a parcel. Parse their natural language description and extract structured booking data. Return a JSON object with ONLY the fields you can extract:
{
  "receiverName": string,
  "receiverPhone": string,
  "receiverAddress": string,
  "receiverCity": string,
  "receiverState": string,
  "receiverPincode": string,
  "weight": string (in kg),
  "numberOfPieces": string,
  "contentDescription": string,
  "declaredValue": string,
  "serviceType": "air" | "surface",
  "notes": string
}

${senderName ? `The sender is ${senderName} (${senderPhone}), address: ${senderAddress}.` : ""}
Important: Focus on extracting receiver details since the sender is the customer themselves. For Indian cities, infer state if possible. Default serviceType to "surface" unless express/urgent/air mentioned.`
          },
          { role: "user", content: description }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 400,
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(parsed);
    } catch (error) {
      console.error("AI smart fill (public) error:", error);
      res.status(500).json({ message: "AI processing failed" });
    }
  });

  // AI Package Measurement (public, no auth)
  app.post("/api/public/ai/measure-package", async (req, res) => {
    try {
      const { imageBase64 } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ message: "Image data is required" });
      }
      if (typeof imageBase64 !== "string" || imageBase64.length > 10_000_000) {
        return res.status(400).json({ message: "Image too large (max ~7MB)" });
      }

      const response = await aiOpenai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are a package measurement assistant. Analyze the photo and estimate dimensions. Return JSON:
{
  "length": number (cm),
  "width": number (cm),
  "height": number (cm),
  "estimatedWeight": number (kg),
  "contentDescription": string,
  "confidence": "low" | "medium" | "high"
}`
          },
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageBase64}` } },
              { type: "text", text: "Measure this package dimensions and estimate weight." }
            ]
          }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 300,
      });

      const measurements = JSON.parse(response.choices[0]?.message?.content || "{}");
      res.json(measurements);
    } catch (error) {
      console.error("AI measure package (public) error:", error);
      res.status(500).json({ message: "AI measurement failed" });
    }
  });

  // Customer track by request #, booking #, or AWB (public, no login)
  app.get("/api/public/track/:trackingNumber", async (req, res) => {
    try {
      const raw = decodeURIComponent(req.params.trackingNumber || "").trim();
      if (!raw) {
        return res.status(400).json({ message: "Tracking number required" });
      }

      const office = await storage.getDefaultBookingOffice();
      if (!office) {
        return res.status(503).json({ message: "Tracking is not available yet" });
      }

      const result = await resolvePublicTrack(office.id, raw);
      if (!result) {
        return res.status(404).json({ message: "No booking or shipment found with this number" });
      }
      res.json(result);
    } catch (error) {
      console.error("Error tracking shipment:", error);
      res.status(500).json({ message: "Failed to track shipment" });
    }
  });

  registerPickupRoutes(app);
  registerHubStaffRoutes(app);
  registerKioskRoutes(app);
  registerLinkBookingRoutes(app, { isCustomerAuthenticated, customerOwnsBookingRequest });

  app.post("/api/public/contact", async (req, res) => {
    const contactInquirySchema = z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(255),
      phone: z.string().trim().max(20).optional().or(z.literal("")),
      subject: z.string().trim().min(1).max(200),
      message: z.string().trim().min(1).max(5000),
      source: z.string().trim().max(80).optional(),
      route: z.string().trim().max(80).optional(),
    });

    try {
      const parsed = contactInquirySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Please check your details and try again." });
      }

      console.log("[contact-inquiry]", {
        ...parsed.data,
        receivedAt: new Date().toISOString(),
      });

      res.json({ message: "Thank you! We will get back to you shortly." });
    } catch (error) {
      console.error("Contact inquiry error:", error);
      res.status(500).json({ message: "Failed to send message" });
    }
  });

  return httpServer;
}
