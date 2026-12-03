import type { Shipment } from "./schema";

export const DELHIVERY_STAGING_BASE_URL = "https://staging-express.delhivery.com";
export const DELHIVERY_PRODUCTION_BASE_URL = "https://track.delhivery.com";
export const DELHIVERY_DEFAULT_BASE_URL = DELHIVERY_STAGING_BASE_URL;

export function isDelhiveryPartner(code?: string | null, name?: string | null): boolean {
  const c = (code ?? "").trim().toUpperCase();
  if (c === "DEL" || c === "DELHIVERY" || c === "DL" || c === "D1") return true;
  return (name ?? "").toLowerCase().includes("delhivery");
}

/** Hub booking account modes for Delhivery One multi-client companies. */
export const DELHIVERY_ACCOUNT_C2C = "delhivery_c2c";
export const DELHIVERY_ACCOUNT_B2B = "delhivery_b2b";
export const DELHIVERY_ACCOUNT_MODES = [DELHIVERY_ACCOUNT_C2C, DELHIVERY_ACCOUNT_B2B] as const;
export type DelhiveryAccountMode = (typeof DELHIVERY_ACCOUNT_MODES)[number];

export function parseDelhiveryAccountMode(value?: string | null): DelhiveryAccountMode {
  const v = (value || "").trim().toLowerCase();
  if (v === DELHIVERY_ACCOUNT_B2B || v === "b2b" || v === "ltl") return DELHIVERY_ACCOUNT_B2B;
  return DELHIVERY_ACCOUNT_C2C;
}

export function isDelhiveryB2bShipment(shipment: { partnerProduct?: string | null }): boolean {
  return parseDelhiveryAccountMode(shipment.partnerProduct) === DELHIVERY_ACCOUNT_B2B;
}

export function delhiveryAccountLabel(mode: DelhiveryAccountMode): string {
  switch (mode) {
    case DELHIVERY_ACCOUNT_C2C:
      return "Domestic C2C";
    case DELHIVERY_ACCOUNT_B2B:
      return "B2B Surface";
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

/** Delhivery rejects &, #, %, ; and backslash in manifestation payloads. */
export function delhiverySafeText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/[&#%;\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const INDIAN_STATES = new Set(
  [
    "andhra pradesh",
    "arunachal pradesh",
    "assam",
    "bihar",
    "chhattisgarh",
    "delhi",
    "goa",
    "gujarat",
    "haryana",
    "himachal pradesh",
    "jharkhand",
    "karnataka",
    "kerala",
    "madhya pradesh",
    "maharashtra",
    "manipur",
    "meghalaya",
    "mizoram",
    "nagaland",
    "odisha",
    "punjab",
    "rajasthan",
    "sikkim",
    "tamil nadu",
    "telangana",
    "tripura",
    "uttar pradesh",
    "uttarakhand",
    "west bengal",
  ].map((s) => s.toLowerCase()),
);

function cityAndState(city: string, state: string): { city: string; state: string } {
  const c = delhiverySafeText(city);
  const s = delhiverySafeText(state);
  if (c && s && INDIAN_STATES.has(c.toLowerCase()) && !INDIAN_STATES.has(s.toLowerCase())) {
    return { city: s, state: c };
  }
  return { city: c, state: s };
}

export function shipmentWeightGrams(shipment: Shipment): number {
  const weightKg = Number.parseFloat(String(shipment.chargeableWeight ?? shipment.weight ?? "0.5"));
  const safeKg = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0.5;
  return Math.max(1, Math.round(safeKg * 1000));
}

export interface DelhiveryCreateInput {
  shipment: Shipment;
  pickupLocation: string;
  clientName?: string | null;
  sellerGstTin?: string | null;
  hsnCode?: string | null;
}

export interface DelhiveryTatInput {
  originPin: string;
  destPin: string;
  mot?: "S" | "E" | "N";
  pdt?: "B2B" | "B2C";
  expectedPickupDate?: string;
}

export interface DelhiveryTatResult {
  tat: number;
  expectedDeliveryDate: string | null;
  raw: unknown;
}

export interface DelhiveryEwayBillItem {
  dcn: string;
  ewbn: string;
}

export interface DelhiveryEditShipmentInput {
  name?: string;
  add?: string;
  phone?: string | string[];
  pin?: string;
  weight?: number;
  shipmentLength?: number;
  shipmentWidth?: number;
  shipmentHeight?: number;
}

function firstProductHsn(shipment: Shipment): string | null {
  const products = Array.isArray(shipment.products) ? shipment.products : [];
  for (const row of products) {
    if (!row || typeof row !== "object") continue;
    const hsn = String((row as { hsn?: string }).hsn ?? "").trim();
    if (hsn) return hsn;
  }
  return null;
}

function productDeclaredValue(shipment: Shipment): number {
  const products = Array.isArray(shipment.products) ? shipment.products : [];
  let total = 0;
  for (const row of products) {
    if (!row || typeof row !== "object") continue;
    const units = Math.max(1, Number.parseFloat(String((row as { units?: string }).units ?? "1")) || 1);
    const price = Number.parseFloat(String((row as { unitPrice?: string }).unitPrice ?? "0")) || 0;
    const discount = Number.parseFloat(String((row as { discount?: string }).discount ?? "0")) || 0;
    total += Math.max(0, units * price - discount);
  }
  return total;
}

/** Classic CMU create.json body. Delhivery One MCP uses a separate sale-order + manifest flow. */
export function buildDelhiveryShipmentBody(input: DelhiveryCreateInput) {
  const { shipment } = input;
  const pickupLocation = (shipment.pickupLocationName || input.pickupLocation || "").trim();
  const weightGm = shipmentWeightGrams(shipment);
  // Delhivery One expects L+B+H >= 15 cm; pad missing dims with a safe cube.
  const rawL = Number.parseFloat(String(shipment.length ?? ""));
  const rawW = Number.parseFloat(String(shipment.width ?? ""));
  const rawH = Number.parseFloat(String(shipment.height ?? ""));
  let length = Number.isFinite(rawL) && rawL > 0 ? rawL : 0;
  let width = Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
  let height = Number.isFinite(rawH) && rawH > 0 ? rawH : 0;
  if (length + width + height < 15) {
    length = length || 5;
    width = width || 5;
    height = height || 5;
    if (length + width + height < 15) height = Math.max(height, 15 - length - width);
  }
  const fromForm = Number.parseFloat(String(shipment.declaredValue ?? ""));
  const fromProducts = productDeclaredValue(shipment);
  const declaredAmount =
    Number.isFinite(fromForm) && fromForm > 0
      ? fromForm
      : fromProducts > 0
        ? fromProducts
        : 100;
  const declared = String(declaredAmount);
  const returnPin = (shipment.senderPincode ?? "").trim();

  const dest = cityAndState(shipment.receiverCity ?? "", shipment.receiverState ?? "");
  const origin = cityAndState(shipment.senderCity ?? "", shipment.senderState ?? "");

  const row: Record<string, string> = {
    name: delhiverySafeText(shipment.receiverName),
    add: delhiverySafeText(shipment.receiverAddress),
    pin: (shipment.receiverPincode ?? "").trim(),
    city: dest.city,
    state: dest.state,
    country: "India",
    phone: (shipment.receiverPhone ?? "").replace(/\D/g, "").slice(-10),
    order: delhiverySafeText(shipment.bookingNumber),
    payment_mode: shipment.orderPaymentType === "cod" ? "COD" : "Prepaid",
    products_desc: delhiverySafeText(shipment.contentDescription) || "General goods",
    quantity: String(shipment.numberOfPieces ?? 1),
    weight: String(weightGm),
    cod_amount:
      shipment.orderPaymentType === "cod"
        ? String(shipment.collectableAmount ?? declared)
        : "0",
    shipping_mode: shipment.serviceType === "air" ? "Express" : "Surface",
    seller_name: delhiverySafeText(shipment.senderName),
    seller_add: delhiverySafeText(shipment.senderAddress),
    return_name: delhiverySafeText(shipment.senderName),
    return_add: delhiverySafeText(shipment.senderAddress),
    return_city: origin.city,
    return_state: origin.state,
    return_country: "India",
    return_phone: (shipment.senderPhone ?? "").replace(/\D/g, "").slice(-10),
    shipment_length: String(length),
    shipment_width: String(width),
    shipment_height: String(height),
    total_amount: declared,
    shipment_value: declared,
  };

  if (returnPin) row.return_pin = returnPin;
  // Do not send `client` unless it is the exact registered Delhivery client id.
  // A wrong value (company legal name, admin person, "M/S …") returns
  // "shipment list contains no data". The API token already selects the account.
  const gstin = (shipment.gstin || input.sellerGstTin || "").trim();
  if (gstin) row.seller_gst_tin = gstin;
  row.hsn_code = firstProductHsn(shipment) || input.hsnCode?.trim() || "999799";

  return {
    shipments: [row],
    pickup_location: { name: pickupLocation.trim() },
  };
}

