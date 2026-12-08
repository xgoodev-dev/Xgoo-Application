import type { Branch, CourierPartner, InsertShipment, Office } from "@shared/schema";
import { DELHIVERY_ACCOUNT_C2C, isDelhiveryPartner } from "@shared/delhivery";
import { isWorldFirstPartner } from "@shared/world-first";
import type { ShipmentImportSource } from "@shared/partner-import";
import {
  listDelhiveryOneShipments,
  rateDelhiveryOneShipment,
  type DelhiveryOneListedShipment,
} from "./integrations/delhivery-one-mcp";
import {
  formatWorldFirstDay,
  listWorldFirstPendingAwbs,
  searchWorldFirstManifests,
  type WorldFirstPendingAwb,
} from "./integrations/world-first-portal";
import {
  getWorldFirstConfigFromEnv,
  trackWorldFirstShipment,
  type WorldFirstTrackResult,
} from "./integrations/world-first";
import {
  calculateDelhiveryShippingCost,
  getDelhiveryConfigFromEnv,
} from "./integrations/delhivery";
import { ensureHubBookingColumns, storage } from "./storage";

export type PartnerPullSummary = {
  delhivery: { created: number; updated: number; skipped: number; error?: string };
  worldFirst: { created: number; updated: number; skipped: number; error?: string };
};

type LocationFallback = {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};

function phoneOrPlaceholder(value?: string | null): string {
  const digits = (value || "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return "0000000000";
}

function moneyText(value: number | null | undefined, fallback = "0"): string {
  if (value == null || !Number.isFinite(value)) return fallback;
  return String(Math.round(value * 100) / 100);
}

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

function isPlausiblePartnerDate(date: Date): boolean {
  if (Number.isNaN(date.getTime())) return false;
  const year = date.getFullYear();
  // Reject epoch/zero placeholders and absurd future years.
  if (year < 2015 || year > new Date().getFullYear() + 1) return false;
  return true;
}

/** Parse partner booking timestamps (epoch, ISO, DD/MM/YYYY, "1st December 2026"). */
function parsePartnerDate(value: unknown): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return isPlausiblePartnerDate(value) ? value : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value <= 0) return null;
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return isPlausiblePartnerDate(date) ? date : null;
  }
  const text = String(value).trim();
  if (!text || text === "0") return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const n = Number(text);
    if (!Number.isFinite(n) || n <= 0) return null;
    const ms = n < 1e12 ? n * 1000 : n;
    const date = new Date(ms);
    return isPlausiblePartnerDate(date) ? date : null;
  }
  const dmy = text.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const hour = Number(dmy[4] || 0);
    const minute = Number(dmy[5] || 0);
    const second = Number(dmy[6] || 0);
    const date = new Date(year, month, day, hour, minute, second);
    return isPlausiblePartnerDate(date) ? date : null;
  }
  // 01-Dec-2026 or 01 Dec 2026
  const dMonY = text.match(
    /^(\d{1,2})[\/\-\s]+([A-Za-z]+)[\/\-\s,]+(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dMonY) {
    const month = MONTH_INDEX[dMonY[2].toLowerCase()];
    if (month != null) {
      let year = Number(dMonY[3]);
      if (year < 100) year += 2000;
      const date = new Date(
        year,
        month,
        Number(dMonY[1]),
        Number(dMonY[4] || 0),
        Number(dMonY[5] || 0),
        Number(dMonY[6] || 0),
      );
      return isPlausiblePartnerDate(date) ? date : null;
    }
  }
  // 1st December 2026 / 1st Dec, 2026 (World First track)
  const ordinal = text.match(
    /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i,
  );
  if (ordinal) {
    const month = MONTH_INDEX[ordinal[2].toLowerCase()];
    if (month != null) {
      const date = new Date(
        Number(ordinal[3]),
        month,
        Number(ordinal[1]),
        Number(ordinal[4] || 0),
        Number(ordinal[5] || 0),
        Number(ordinal[6] || 0),
      );
      return isPlausiblePartnerDate(date) ? date : null;
    }
  }
  const date = new Date(text);
  return isPlausiblePartnerDate(date) ? date : null;
}

function isWeakText(value?: string | null): boolean {
  const text = (value || "").trim().toLowerCase();
  if (!text) return true;
  return (
    text === "office address" ||
    text === "address unavailable" ||
    text === "pickup location" ||
    text === "courier point" ||
    text === "destination" ||
    text === "consignee address" ||
    text === "us" ||
    text === "in" ||
    text === "ind" ||
    text === "india"
  );
}

function mapDelhiveryStatus(status: string): string {
  const s = status.toLowerCase();
  if (/cancel|rto|returned|lost/.test(s)) return "cancelled";
  if (/deliver/.test(s)) return "delivered";
  // Ready-for-pickup / ready-to-ship must stay booked (contains "pickup"/"manifest" text).
  if (/ready|awaiting|pending|created|uploaded|booked|label|manifested/.test(s)) return "booked";
  if (/transit|dispatched|ofd|out for|bag|in.?scan|reached|shipped/.test(s)) return "in_transit";
  if (/picked.?up|pickup|picked|manifest/.test(s)) return "picked_up";
  return "booked";
}

function mapWorldFirstStatus(status: string): string {
  const s = status.toLowerCase();
  if (/cancel|void|rto|return/.test(s)) return "cancelled";
  if (/deliver/.test(s)) return "delivered";
  if (/transit|depart|arriv|facility|out for|customs|warehouse|export|import|processing|loaded/.test(s)) {
    return "in_transit";
  }
  if (/pickup|picked|label|book/.test(s)) return "picked_up";
  return "booked";
}

function locationFallback(office: Office | undefined, branch: Branch | null | undefined): LocationFallback {
  return {
    name: branch?.name || office?.name || "XGoo Hub",
    phone: phoneOrPlaceholder(branch?.phone || office?.phone),
    address: (branch?.address || office?.address || "").trim() || "Address unavailable",
    city: branch?.city || office?.city || "",
    state: branch?.state || office?.state || "",
    pincode: branch?.pincode || office?.pincode || "",
  };
}

function findPartner(
  partners: CourierPartner[],
  kind: "delhivery" | "world_first",
): CourierPartner | undefined {
  return partners.find((partner) =>
    kind === "delhivery"
      ? isDelhiveryPartner(partner.code, partner.name)
      : isWorldFirstPartner(partner.code, partner.name),
  );
}

function pendingAwb(row: WorldFirstPendingAwb): string {
  return String(
    row.Awbno ||
      row.AWBNo ||
      row.awbno ||
      row.AwbNo ||
      row.AWB ||
      row.ForwardingNo ||
      "",
  ).trim();
}

function pendingCell(row: WorldFirstPendingAwb, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return "";
}

async function upsertByAwb(input: {
  officeId: string;
  branchId?: string | null;
  partnerId?: string | null;
  awb: string;
  importSource: ShipmentImportSource;
  patch: Partial<InsertShipment>;
  create: InsertShipment;
}): Promise<"created" | "updated" | "skipped"> {
  const orderRef = (input.patch.channelOrderId || input.create.channelOrderId || "").trim();
  const existing =
    (await storage.getShipmentByOfficeAndTracking(input.officeId, input.awb)) ||
    (orderRef
      ? await storage.getShipmentByOfficeAndTracking(input.officeId, `ORD-${orderRef}`)
      : undefined);
  if (existing) {
    await storage.updateShipmentImport(existing.id, {
      ...input.patch,
      importSource: existing.importSource === "hub" ? "hub" : input.importSource,
      partnerSyncStatus: "synced",
      partnerSyncedAt: new Date(),
      externalAwb: input.awb,
      // Pending pulls are keyed ORD-<order>; replace that once Delhivery assigns the real AWB.
      awbNumber:
        existing.awbNumber && !(existing.awbNumber.startsWith("ORD-") && !input.awb.startsWith("ORD-"))
          ? existing.awbNumber
          : input.awb,
      courierPartnerId: existing.courierPartnerId || input.partnerId || null,
      branchId: existing.branchId || input.branchId || null,
    });
    return "updated";
  }
  await storage.createShipment(
    {
      ...input.create,
      officeId: input.officeId,
      branchId: input.branchId || null,
      courierPartnerId: input.partnerId || null,
      importSource: input.importSource,
      externalAwb: input.awb,
      awbNumber: input.awb,
      partnerSyncStatus: "synced",
      partnerSyncedAt: new Date(),
      partnerSyncError: null,
    },
    null,
    "SR",
  );
  return "created";
}

function delhiveryToCreate(
  row: DelhiveryOneListedShipment,
  office: Office | undefined,
  partnerId: string | undefined,
  fallback: LocationFallback,
): { create: InsertShipment; patch: Partial<InsertShipment> } {
  // grand_total_value on Delhivery One is order/item value, not freight paid.
  const declared = moneyText(row.grandTotal, "0");
  const cod = row.codAmount != null && row.codAmount > 0;
  const weakSenderAddress = isWeakText(row.senderAddress);
  const weakSenderPhone = phoneOrPlaceholder(row.senderPhone) === "0000000000";
  const bookedAt =
    parsePartnerDate(row.manifestedAt) ||
    parsePartnerDate(row.createdAt) ||
    parsePartnerDate(row.updatedAt);
  const patch: Partial<InsertShipment> = {
    channelOrderId: row.orderNumber,
    pickupLocationName: row.pickupLocationName,
    senderName: row.senderName || fallback.name,
    senderPhone: weakSenderPhone ? fallback.phone : phoneOrPlaceholder(row.senderPhone),
    senderAddress: weakSenderAddress ? fallback.address : row.senderAddress,
    senderCity: row.senderCity || fallback.city,
    senderState: row.senderState || fallback.state,
    senderPincode: row.senderPincode || fallback.pincode,
    senderCountry: "India",
    receiverName: row.receiverName,
    receiverPhone: phoneOrPlaceholder(row.receiverPhone),
    receiverAddress: row.receiverAddress,
    receiverCity: row.receiverCity,
    receiverState: row.receiverState,
    receiverPincode: row.receiverPincode,
    receiverCountry: "India",
    weight: String(row.weightKg),
    numberOfPieces: row.pieces,
    contentDescription: row.productDescription,
    serviceType: /express/i.test(row.shippingMode || "") ? "air" : "surface",
    orderPaymentType: cod ? "cod" : "prepaid",
    collectableAmount: cod ? moneyText(row.codAmount) : null,
    declaredValue: declared !== "0" ? declared : null,
    currency: row.currency || "INR",
    shipmentType: "domestic",
    status: mapDelhiveryStatus(row.status),
    ...(bookedAt ? { bookedAt } : {}),
  };
  const create: InsertShipment = {
    ...patch,
    officeId: office?.id || "",
    courierPartnerId: partnerId || null,
    senderName: patch.senderName!,
    senderPhone: patch.senderPhone!,
    senderAddress: patch.senderAddress!,
    receiverName: patch.receiverName!,
    receiverPhone: patch.receiverPhone!,
    receiverAddress: patch.receiverAddress!,
    weight: patch.weight!,
    serviceType: patch.serviceType || "surface",
    orderPaymentType: patch.orderPaymentType || "prepaid",
    // Freight filled after enrichDelhiveryFreight; never store item value as freight.
    totalAmount: "0",
    baseAmount: "0",
    shippingCharges: "0",
    shipmentType: "domestic",
    status: patch.status || "booked",
    importSource: "delhivery",
  };
  return { create, patch };
}

async function enrichDelhiveryFreight(
  row: DelhiveryOneListedShipment,
  patch: Partial<InsertShipment>,
): Promise<Partial<InsertShipment>> {
  const originPin = (row.senderPincode || "").trim();
  const destPin = (row.receiverPincode || "").trim();
  if (!originPin || !destPin) return patch;
  const express = /express|air/i.test(row.shippingMode || "");
  const withFreight = (total: number, gst: number | null | undefined) => {
    const freight = moneyText(total, "0");
    if (freight === "0") return patch;
    return {
      ...patch,
      shippingCharges: freight,
      baseAmount: freight,
      totalAmount: freight,
      gstAmount: moneyText(gst ?? 0, "0"),
    };
  };

  // Delhivery One rate card (same login that lists the shipments).
  // Do not pass the AWB: with awb_number Delhivery prices zone "A" instead of the real
  // origin→destination zone (e.g. ₹143.58 vs the ₹194.97 Delhivery One shows on the order).
  try {
    const rate = await rateDelhiveryOneShipment({
      awb: null,
      originPin,
      destinationPin: destPin,
      weightKg: row.weightKg,
      express,
      codAmount: row.codAmount,
    });
    if (rate) return { ...withFreight(rate.totalAmount, rate.gstAmount), partnerProduct: DELHIVERY_ACCOUNT_C2C };
  } catch (error) {
    console.warn(`[partner-import] Delhivery One rate failed for ${row.awb}:`, error instanceof Error ? error.message : error);
  }

  // Fallback: classic Delhivery API token.
  const config = getDelhiveryConfigFromEnv();
  if (!config) return patch;
  try {
    const cost = await calculateDelhiveryShippingCost(config, {
      md: express ? "E" : "S",
      cgm: Math.max(1, Math.round(row.weightKg * 1000)),
      o_pin: originPin,
      d_pin: destPin,
      pt: row.codAmount != null && row.codAmount > 0 ? "COD" : "Pre-paid",
    });
    return { ...withFreight(cost.totalAmount, cost.gstAmount), partnerProduct: DELHIVERY_ACCOUNT_C2C };
  } catch (error) {
    console.warn(`[partner-import] Delhivery rate API failed for ${row.awb}:`, error instanceof Error ? error.message : error);
    return patch;
  }
}

function pendingMoney(row: WorldFirstPendingAwb, keys: string[]): number | null {
  for (const key of keys) {
    const raw = pendingCell(row, [key]);
    if (!raw) continue;
    const amount = Number.parseFloat(raw.replace(/,/g, ""));
    if (Number.isFinite(amount) && amount > 0) return amount;
  }
  return null;
}

/**
 * Older pulls stored day-end `total_amount` in declaredValue and left freight at 0.
 * Move that charged amount into total / partner freight fields.
 */
async function repairWorldFirstMisfiledFreight(officeId: string): Promise<number> {
  const rows = await storage.getShipmentsByOffice(officeId);
  let fixed = 0;
  for (const row of rows) {
    if (row.importSource !== "world_first") continue;
    const shipping = Number.parseFloat(String(row.shippingCharges || "0"));
    const total = Number.parseFloat(String(row.totalAmount || "0"));
    const declared = Number.parseFloat(String(row.declaredValue || "0"));
    // Skip when freight already present, or there is no misfiled declared charge.
    if (shipping > 0 || total > 0 || !(declared > 0)) continue;
    const amount = moneyText(declared);
    await storage.updateShipmentImport(row.id, {
      shippingCharges: amount,
      totalAmount: amount,
      baseAmount: amount,
      declaredValue: null,
    });
    fixed += 1;
  }
  return fixed;
}

function worldFirstToCreate(
  row: WorldFirstPendingAwb,
  office: Office | undefined,
  partnerId: string | undefined,
  fallback: LocationFallback,
): { awb: string; create: InsertShipment; patch: Partial<InsertShipment> } | null {
  const awb = pendingAwb(row);
  if (!awb) return null;
  const origin = pendingCell(row, ["Origin", "org", "OriginName"]);
  const destinationCode = pendingCell(row, ["Destination_code", "DestinationCode", "dest"]);
  const destination = pendingCell(row, ["Destination", "DestinationName"]);
  const vendor = pendingCell(row, ["Vendor", "VendorName", "vendor_name"]);
  const weightRaw = pendingCell(row, ["ChargedWeight", "Weight", "ActlWeight"]);
  // Day-end / pending AWB `total_amount` (and Amount) is the charged/paid freight,
  // not goods value — same column shown as Amount on World First Day End.
  const freight = pendingMoney(row, [
    "total_amount",
    "Total_Amount",
    "Freight_Charges",
    "FreightCharges",
    "Freight",
    "ChargedAmount",
    "ContractCharges",
    "Contract_Charges",
    "shipping_charges",
    "ShippingCharges",
    "Rate",
    "Amount",
    "Total",
    "GrandTotal",
  ]);
  const declared = pendingMoney(row, [
    "InvoiceValue",
    "Invoice_Value",
    "DeclaredValue",
    "Declared_Value",
    "GoodsValue",
  ]);
  const freightText = freight != null ? moneyText(freight) : "0";
  const declaredText = declared != null ? moneyText(declared) : null;
  const weight = Number.parseFloat(weightRaw) || 0.5;
  const shipper =
    pendingCell(row, ["Shipper_Name", "ShipperName", "Shipper"]) || fallback.name;
  const consignee =
    pendingCell(row, ["Consignee_Name", "ConsigneeName", "Consignee", "Receiver"]) ||
    destination ||
    "Consignee";
  const looksIntl = Boolean(
    (destinationCode && destinationCode.toUpperCase() !== "IN" && destinationCode.toUpperCase() !== "IND") ||
      (destination && !/india|ind\b/i.test(destination)),
  );
  const voided = /true|1|yes/i.test(pendingCell(row, ["VoidStatus", "voidstatus", "Void"]));
  const receiverPlace = destination || destinationCode || "Destination";
  const bookedAt =
    parsePartnerDate(
      pendingCell(row, [
        "BookDate",
        "BookingDate",
        "BookingDate1",
        "booking_date",
        "CreatedDate",
        "created_at",
        "ManifestDate",
        "manifest_date",
      ]),
    ) || null;
  const patch: Partial<InsertShipment> = {
    channelOrderId: pendingCell(row, ["Ref_no", "RefNo", "CustomerRefNo"]) || null,
    senderName: shipper,
    senderPhone: fallback.phone,
    senderAddress: fallback.address,
    senderCity: origin || fallback.city,
    senderState: fallback.state,
    senderPincode: fallback.pincode,
    senderCountry: "India",
    receiverName: consignee,
    receiverPhone: phoneOrPlaceholder(pendingCell(row, ["Mobile", "Phone", "ConsigneeMobile"])),
    receiverAddress: pendingCell(row, ["Address", "ConsigneeAddress"]) || receiverPlace,
    receiverCity: destination || destinationCode || "",
    receiverCountry: looksIntl ? destination || destinationCode || null : "India",
    destinationCode: destinationCode || null,
    destinationCountry: looksIntl ? destination || destinationCode : null,
    shipmentType: looksIntl ? "international" : "domestic",
    weight: String(weight),
    numberOfPieces: Number.parseInt(pendingCell(row, ["Pcs", "Pieces", "NoOfPcs"]) || "1", 10) || 1,
    partnerVendor: vendor || null,
    declaredValue: declaredText,
    shippingCharges: freightText,
    totalAmount: freightText,
    baseAmount: freightText,
    serviceType: "air",
    orderPaymentType: "prepaid",
    contentDescription: pendingCell(row, ["Content", "Product"]) || "World First shipment",
    status: voided ? "cancelled" : "booked",
    ...(bookedAt ? { bookedAt } : {}),
  };
  const create: InsertShipment = {
    ...patch,
    officeId: office?.id || "",
    courierPartnerId: partnerId || null,
    senderName: patch.senderName!,
    senderPhone: patch.senderPhone!,
    senderAddress: patch.senderAddress!,
    receiverName: patch.receiverName!,
    receiverPhone: patch.receiverPhone!,
    receiverAddress: patch.receiverAddress!,
    weight: patch.weight!,
    serviceType: "air",
    orderPaymentType: "prepaid",
    totalAmount: freightText,
    baseAmount: freightText,
    shipmentType: patch.shipmentType || "domestic",
    status: patch.status || "booked",
    importSource: "world_first",
  };
  return { awb, create, patch };
}

function applyWorldFirstTrack(
  patch: Partial<InsertShipment>,
  track: WorldFirstTrackResult,
): Partial<InsertShipment> {
  const destinationName = track.destinationCountry || track.destination;
  const next: Partial<InsertShipment> = {
    ...patch,
    senderName: track.shipperName || patch.senderName,
    senderCity: track.origin || patch.senderCity,
    senderCountry: track.originCountry || patch.senderCountry || "India",
    receiverName: track.consigneeName || patch.receiverName,
    receiverCountry: destinationName || patch.receiverCountry,
    destinationCountry: destinationName || patch.destinationCountry,
    partnerVendor: track.vendor || patch.partnerVendor,
    partnerService: track.serviceName || patch.partnerService,
    channelOrderId: track.refNo || patch.channelOrderId,
    weight: track.weight || patch.weight,
    status: mapWorldFirstStatus(track.status),
  };
  if (destinationName) {
    next.receiverAddress = isWeakText(patch.receiverAddress) ? destinationName : patch.receiverAddress;
    next.receiverCity = isWeakText(patch.receiverCity) ? destinationName : patch.receiverCity;
    next.shipmentType = /india/i.test(destinationName) ? "domestic" : "international";
  }
  if (track.vendorAwb) {
    next.contentDescription = [
      patch.contentDescription && patch.contentDescription !== "World First shipment"
        ? patch.contentDescription
        : null,
      `Vendor AWB ${track.vendorAwb}`,
      track.serviceName ? `Service ${track.serviceName}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const bookedAt = parsePartnerDate(track.bookingDate);
  if (bookedAt) next.bookedAt = bookedAt;
  return next;
}

async function resolvePullBranch(officeId: string, preferred?: string | null): Promise<Branch | null> {
  const branches = await storage.getBranchesByOffice(officeId);
  const active = branches.filter((branch) => branch.isActive !== false);
  if (preferred) {
    return active.find((branch) => branch.id === preferred) || active[0] || null;
  }
  return active.find((branch) => branch.isPrimary) || active[0] || null;
}

export async function pullPartnerShipmentsIntoHub(input: {
  officeId: string;
  branchId?: string | null;
  days?: number;
}): Promise<PartnerPullSummary> {
  await ensureHubBookingColumns();
  const office = await storage.getOffice(input.officeId);
  const partners = await storage.getPartnersByOffice(input.officeId);
  const delhiveryPartner = findPartner(partners, "delhivery");
  const worldFirstPartner = findPartner(partners, "world_first");
  const branch = await resolvePullBranch(input.officeId, input.branchId);
  const branchId = branch?.id || null;
  const fallback = locationFallback(office, branch);
  const days = Math.max(1, input.days ?? 365);
  const wfConfig = getWorldFirstConfigFromEnv();

  const summary: PartnerPullSummary = {
    delhivery: { created: 0, updated: 0, skipped: 0 },
    worldFirst: { created: 0, updated: 0, skipped: 0 },
  };

  try {
    const rows = await listDelhiveryOneShipments({ days, pageSize: 100, maxPages: 40 });
    // Only spend rate lookups on shipments that do not have correct freight yet.
    // Pulled rows get partnerProduct once they are rated with the zone-correct rate; older pulls
    // without it were priced with the AWB (wrong zone) and are re-rated once.
    const pricedTracking = new Set<string>();
    for (const existing of await storage.getShipmentsByOffice(input.officeId)) {
      if (!(Number.parseFloat(String(existing.totalAmount || "0")) > 0)) continue;
      if (existing.importSource === "delhivery" && !(existing.partnerProduct || "").trim()) continue;
      for (const key of [existing.awbNumber, existing.externalAwb]) {
        if (key) pricedTracking.add(key);
      }
    }
    let freightLookups = 0;
    for (const row of rows) {
      try {
        const mapped = delhiveryToCreate(row, office, delhiveryPartner?.id, fallback);
        // Cap rate lookups per pull so a large catalogue still imports quickly;
        // unpriced rows left over are picked up by the next pull.
        const shouldRate = !pricedTracking.has(row.awb) && freightLookups < 150;
        const enrichedPatch = shouldRate
          ? await enrichDelhiveryFreight(row, mapped.patch)
          : mapped.patch;
        if (shouldRate) freightLookups += 1;
        const freight = Number.parseFloat(String(enrichedPatch.shippingCharges || "0"));
        const hasFreight = Number.isFinite(freight) && freight > 0;
        const amountFields = hasFreight
          ? {
              shippingCharges: enrichedPatch.shippingCharges,
              baseAmount: enrichedPatch.baseAmount,
              totalAmount: enrichedPatch.totalAmount,
              gstAmount: enrichedPatch.gstAmount,
            }
          : {};
        const create = {
          ...mapped.create,
          ...enrichedPatch,
          ...amountFields,
          importSource: "delhivery" as const,
        };
        const result = await upsertByAwb({
          officeId: input.officeId,
          branchId,
          partnerId: delhiveryPartner?.id,
          awb: row.awb,
          importSource: "delhivery",
          patch: {
            ...enrichedPatch,
            ...amountFields,
            ...(branchId ? { branchId } : {}),
          },
          create,
        });
        summary.delhivery[result] += 1;
      } catch {
        summary.delhivery.skipped += 1;
      }
    }
  } catch (error) {
    summary.delhivery.error = error instanceof Error ? error.message : "Delhivery pull failed";
  }

  if (wfConfig) {
    try {
      const to = new Date();
      const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const fromDate = formatWorldFirstDay(from);
      const toDate = formatWorldFirstDay(to);
      const pendingRows = await listWorldFirstPendingAwbs({ fromDate, toDate });
      let manifestRows: WorldFirstPendingAwb[] = [];
      try {
        const manifests = await searchWorldFirstManifests({ fromDate, toDate });
        manifestRows = manifests.result || [];
      } catch {
        // Pending AWBs still import if manifest search fails.
      }
      const rowsByAwb = new Map<string, WorldFirstPendingAwb>();
      for (const row of manifestRows) {
        const awb = pendingAwb(row);
        if (awb) rowsByAwb.set(awb, row);
      }
      // Pending / day-end AWBs overwrite manifests when both exist.
      for (const row of pendingRows) {
        const awb = pendingAwb(row);
        if (awb) rowsByAwb.set(awb, row);
      }
      for (const row of rowsByAwb.values()) {
        const mapped = worldFirstToCreate(row, office, worldFirstPartner?.id, fallback);
        if (!mapped) {
          summary.worldFirst.skipped += 1;
          continue;
        }
        let patch = mapped.patch;
        let create = mapped.create;
        try {
          const track = await trackWorldFirstShipment(wfConfig, mapped.awb);
          patch = applyWorldFirstTrack(patch, track);
          create = { ...create, ...patch, importSource: "world_first" };
        } catch {
          // Pending / early AWB rows still import even if tracking enrichment fails.
        }
        const result = await upsertByAwb({
          officeId: input.officeId,
          branchId,
          partnerId: worldFirstPartner?.id,
          awb: mapped.awb,
          importSource: "world_first",
          patch: { ...patch, ...(branchId ? { branchId } : {}) },
          create,
        });
        summary.worldFirst[result] += 1;
      }
      // Repair rows that still have day-end charge parked in declaredValue.
      await repairWorldFirstMisfiledFreight(input.officeId);
    } catch (error) {
      summary.worldFirst.error = error instanceof Error ? error.message : "World First pull failed";
    }
  } else {
    summary.worldFirst.error = "World First API is not configured.";
  }

  return summary;
}
