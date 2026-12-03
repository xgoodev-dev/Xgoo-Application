import type { Shipment } from "@shared/schema";
import {
  delhiverySafeText,
  shipmentWeightGrams,
  type DelhiveryCreateInput,
} from "@shared/delhivery";

/** Production B2B / LTL clients API (overridable via DELHIVERY_B2B_API_BASE_URL). */
export const DELHIVERY_B2B_DEFAULT_BASE_URL = "https://ltl-clients-api.delhivery.com";

export interface DelhiveryB2bConfig {
  apiToken: string;
  baseUrl: string;
}

export function getDelhiveryB2bConfigFromEnv(): DelhiveryB2bConfig | null {
  const apiToken = process.env.DELHIVERY_B2B_API_TOKEN?.trim();
  if (!apiToken) return null;
  const baseUrl = (
    process.env.DELHIVERY_B2B_API_BASE_URL?.trim() || DELHIVERY_B2B_DEFAULT_BASE_URL
  ).replace(/\/$/, "");
  return { apiToken, baseUrl };
}

export function delhiveryB2bConfigPublicStatus() {
  const config = getDelhiveryB2bConfigFromEnv();
  return {
    configured: Boolean(config),
    baseUrl: config?.baseUrl ?? DELHIVERY_B2B_DEFAULT_BASE_URL,
  };
}

function authHeaders(config: DelhiveryB2bConfig): HeadersInit {
  // Some B2B tenants issue JWT-style tokens; others use classic "Token …".
  const token = config.apiToken;
  const scheme = token.includes(".") ? "Bearer" : "Token";
  return {
    Authorization: `${scheme} ${token}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Delhivery B2B returned invalid JSON (${res.status}): ${text.slice(0, 240)}`);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function extractLrn(parsed: Record<string, unknown>): string | null {
  const data = asRecord(parsed.data) || asRecord(parsed.result) || parsed;
  return (
    pickString(
      data.lrn,
      data.lrnum,
      data.lr_number,
      data.LRN,
      data.job_id,
      data.waybill,
      data.awb,
      parsed.lrn,
      parsed.lrnum,
    ) || null
  );
}

function buildB2bManifestBody(input: DelhiveryCreateInput) {
  const { shipment } = input;
  const weightGm = shipmentWeightGrams(shipment);
  const weightKg = Math.max(0.5, weightGm / 1000);
  const length = Math.max(1, Number.parseFloat(String(shipment.length ?? "10")) || 10);
  const width = Math.max(1, Number.parseFloat(String(shipment.width ?? "10")) || 10);
  const height = Math.max(1, Number.parseFloat(String(shipment.height ?? "10")) || 10);
  const pieces = Math.max(1, shipment.numberOfPieces ?? 1);
  const invoiceValue =
    Number.parseFloat(String(shipment.declaredValue ?? "")) ||
    Number.parseFloat(String(shipment.totalAmount ?? "")) ||
    100;
  const invoiceNumber =
    (shipment.invoiceNumber || "").trim() ||
    (shipment.bookingNumber || "").trim() ||
    (shipment.channelOrderId || "").trim() ||
    `INV-${Date.now()}`;
  const invoiceDate =
    (shipment.invoiceDate || "").trim() || new Date().toISOString().slice(0, 10);
  const pickupName = (shipment.pickupLocationName || input.pickupLocation || "").trim();
  const paymentMode = shipment.orderPaymentType === "cod" ? "COD" : "Prepaid";
  const codAmount =
    shipment.orderPaymentType === "cod"
      ? Number.parseFloat(String(shipment.collectableAmount ?? shipment.declaredValue ?? invoiceValue)) ||
        invoiceValue
      : 0;

  return {
    pickup_location: pickupName,
    dropoff_location: {
      consignee_name: delhiverySafeText(shipment.receiverName),
      name: delhiverySafeText(shipment.receiverName),
      address: delhiverySafeText(shipment.receiverAddress),
      address1: delhiverySafeText(shipment.receiverAddress),
      city: delhiverySafeText(shipment.receiverCity),
      state: delhiverySafeText(shipment.receiverState),
      zip: (shipment.receiverPincode || "").trim(),
      pin: (shipment.receiverPincode || "").trim(),
      phone: (shipment.receiverPhone || "").replace(/\D/g, "").slice(-10),
      email: (shipment.receiverEmail || "").trim() || undefined,
    },
    weight: Number(weightKg.toFixed(3)),
    weight_g: weightGm,
    box_count: pieces,
    quantity: pieces,
    dimensions: [
      {
        length,
        width,
        breadth: width,
        height,
        count: pieces,
      },
    ],
    invoices: [
      {
        invoice_number: invoiceNumber,
        inv_number: invoiceNumber,
        invoice_date: invoiceDate,
        invoice_value: invoiceValue,
        invoice_amount: invoiceValue,
        ewaybill: "",
      },
    ],
    invoice_number: invoiceNumber,
    invoice_date: invoiceDate,
    invoice_amount: invoiceValue,
    invoice_value: invoiceValue,
    amount: invoiceValue,
    cod_amount: codAmount,
    d_mode: paymentMode,
    payment_mode: paymentMode,
    freight_mode: "FOD",
    product_description:
      delhiverySafeText(shipment.contentDescription) || "General goods",
    products_desc: delhiverySafeText(shipment.contentDescription) || "General goods",
    order_id: delhiverySafeText(shipment.bookingNumber) || delhiverySafeText(shipment.channelOrderId),
    client_order_id:
      delhiverySafeText(shipment.bookingNumber) || delhiverySafeText(shipment.channelOrderId),
    rov_insurance: false,
  };
}

export interface DelhiveryB2bCreateResult {
  lrn: string;
  raw: unknown;
}

export async function createDelhiveryB2bShipment(
  config: DelhiveryB2bConfig,
  input: DelhiveryCreateInput,
): Promise<DelhiveryB2bCreateResult> {
  if (!(input.shipment.invoiceNumber || "").trim() && !(input.shipment.bookingNumber || "").trim()) {
    throw new Error("B2B Surface bookings need an invoice number.");
  }
  const pickupName = (input.shipment.pickupLocationName || input.pickupLocation || "").trim();
  if (!pickupName) {
    throw new Error("Select a Delhivery pickup location before booking B2B Surface.");
  }

  const body = buildB2bManifestBody(input);
  const paths = ["/manifest/", "/manifest", "/fm/request/new/", "/api/freight/manifest/"];
  let lastError = "Delhivery B2B manifestation failed.";

  for (const path of paths) {
    const res = await fetch(`${config.baseUrl}${path}`, {
      method: "POST",
      headers: authHeaders(config),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    const parsed = await readJson(res).catch(async () => {
      const text = await res.clone().text().catch(() => "");
      return { message: text.slice(0, 300), success: false } as Record<string, unknown>;
    });
    const lrn = extractLrn(parsed);
    if (res.ok && lrn) {
      return { lrn, raw: parsed };
    }
    const message =
      pickString(parsed.message, parsed.error, parsed.rmk, parsed.remark, parsed.detail) ||
      `HTTP ${res.status}`;
    lastError = `Delhivery B2B ${path}: ${message}`;
    // Auth / not-found on this path — try the next known endpoint.
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Delhivery B2B API rejected the token (${res.status}). Check DELHIVERY_B2B_API_TOKEN from Delhivery One → B2B API setup.`,
      );
    }
    if (res.status !== 404 && res.status !== 405) {
      // Likely a validation error from the correct host/path.
      if (res.status >= 400 && res.status < 500) {
        throw new Error(lastError);
      }
    }
  }

  throw new Error(
    `${lastError} Set DELHIVERY_B2B_API_BASE_URL if your B2B tenant uses a different host.`,
  );
}

export async function fetchDelhiveryB2bLabelUrl(
  config: DelhiveryB2bConfig,
  lrn: string,
): Promise<string | null> {
  const id = lrn.trim();
  if (!id) return null;
  const candidates = [
    `${config.baseUrl}/label/get_urls/?lrn=${encodeURIComponent(id)}`,
    `${config.baseUrl}/label/get_urls?lrn=${encodeURIComponent(id)}`,
    `${config.baseUrl}/api/freight/labels/?lrn=${encodeURIComponent(id)}`,
    `${config.baseUrl}/print/label/?lrn=${encodeURIComponent(id)}`,
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        headers: authHeaders(config),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) continue;
      const parsed = await readJson(res);
      const data = asRecord(parsed.data) || parsed;
      const link =
        pickString(
          data.shipping_label,
          data.label_url,
          data.pdf_download_link,
          data.pdf_url,
          data.url,
          Array.isArray(data.packages)
            ? (asRecord(data.packages[0])?.pdf_download_link as string)
            : null,
        ) || null;
      if (link) return link;
    } catch {
      // try next
    }
  }
  return null;
}

export interface DelhiveryB2bTrackResult {
  waybill: string;
  status: string;
  origin: string | null;
  destination: string | null;
  orderNumber: string | null;
  scans: Array<{
    status: string;
    location: string | null;
    at: string | null;
    instructions: string | null;
  }>;
  raw: unknown;
}

export async function trackDelhiveryB2bShipment(
  config: DelhiveryB2bConfig,
  lrn: string,
): Promise<DelhiveryB2bTrackResult | null> {
  const id = lrn.trim();
  if (!id) return null;
  const candidates = [
    `${config.baseUrl}/track/${encodeURIComponent(id)}/`,
    `${config.baseUrl}/track/?lrn=${encodeURIComponent(id)}`,
    `${config.baseUrl}/api/freight/track/?lrn=${encodeURIComponent(id)}`,
    `${config.baseUrl}/fm/request/status/?lrn=${encodeURIComponent(id)}`,
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        headers: authHeaders(config),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) continue;
      const parsed = await readJson(res);
      const data = asRecord(parsed.data) || parsed;
      const status =
        pickString(data.shipment_status, data.status, data.status_type, parsed.status) || "Unknown";
      const origin =
        pickString(
          data.origin_city,
          asRecord(data.origin)?.city,
          asRecord(data.pickup_details)?.city,
        ) || null;
      const destination =
        pickString(data.destination_city, asRecord(data.destination)?.city) || null;
      const orderNumber = pickString(data.order_id, data.client_order_id, parsed.order_id);
      return {
        waybill: pickString(data.lrn, data.lrnum, parsed.lrn) || id,
        status,
        origin,
        destination,
        orderNumber,
        scans: [
          {
            status,
            location: destination || origin,
            at: pickString(data.manifested_at, data.updated_at, data.created_at),
            instructions: pickString(data.remarks, data.message),
          },
        ],
        raw: parsed,
      };
    } catch {
      // try next endpoint
    }
  }
  return null;
}

export async function cancelDelhiveryB2bShipment(
  config: DelhiveryB2bConfig,
  lrn: string,
): Promise<void> {
  const id = lrn.trim();
  const paths = [
    `/cancel/`,
    `/api/freight/cancel/`,
    `/fm/request/cancel/`,
  ];
  let lastError = "Delhivery B2B cancel failed.";
  for (const path of paths) {
    const res = await fetch(`${config.baseUrl}${path}`, {
      method: "POST",
      headers: authHeaders(config),
      body: JSON.stringify({ lrn: id, lrnum: id }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return;
    const parsed = await readJson(res).catch(() => ({} as Record<string, unknown>));
    lastError =
      pickString(parsed.message, parsed.error) || `Delhivery B2B cancel HTTP ${res.status}`;
    if (res.status === 404 || res.status === 405) continue;
    if (res.status >= 400 && res.status < 500) throw new Error(lastError);
  }
  throw new Error(lastError);
}

export function shipmentNeedsB2bInvoice(shipment: Pick<Shipment, "invoiceNumber" | "bookingNumber">) {
  return Boolean((shipment.invoiceNumber || shipment.bookingNumber || "").trim());
}
