import {
  buildDelhiveryShipmentBody,
  DELHIVERY_DEFAULT_BASE_URL,
  DELHIVERY_PRODUCTION_BASE_URL,
  DELHIVERY_STAGING_BASE_URL,
  type DelhiveryCreateInput,
  type DelhiveryTatInput,
  type DelhiveryTatResult,
  type DelhiveryEwayBillItem,
  type DelhiveryEditShipmentInput,
} from "@shared/delhivery";

export interface DelhiveryConfig {
  apiToken: string;
  pickupLocation: string;
  baseUrl: string;
  clientName: string | null;
  sellerGstTin: string | null;
  hsnCode: string | null;
  pickupTime: string;
  skipPickup: boolean;
}

function envFlag(value: string | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function getDelhiveryConfigFromEnv(): DelhiveryConfig | null {
  const apiToken = process.env.DELHIVERY_API_TOKEN?.trim();
  const pickupLocation = process.env.DELHIVERY_PICKUP_LOCATION?.trim();
  if (!apiToken || !pickupLocation) return null;

  const baseUrl = (process.env.DELHIVERY_API_BASE_URL?.trim() || DELHIVERY_DEFAULT_BASE_URL).replace(
    /\/$/,
    "",
  );

  return {
    apiToken,
    pickupLocation,
    baseUrl,
    clientName: process.env.DELHIVERY_CLIENT_NAME?.trim() || null,
    sellerGstTin: process.env.DELHIVERY_SELLER_GST_TIN?.trim() || null,
    hsnCode: process.env.DELHIVERY_HSN_CODE?.trim() || "999799",
    pickupTime: process.env.DELHIVERY_PICKUP_TIME?.trim() || "16:00:00",
    skipPickup: envFlag(process.env.DELHIVERY_SKIP_PICKUP),
  };
}

export function delhiveryConfigPublicStatus() {
  const config = getDelhiveryConfigFromEnv();
  return {
    configured: !!config,
    baseUrl: config?.baseUrl ?? null,
    pickupLocation: config?.pickupLocation ?? null,
    clientName: config?.clientName ?? null,
    skipPickup: config?.skipPickup ?? false,
    environment: config?.baseUrl?.includes("track.delhivery.com") ? "production" : "staging",
    mcpConfigured: Boolean(
      process.env.D1_CLIENT_ID?.trim() &&
        process.env.D1_CLIENT_SECRET?.trim() &&
        process.env.D1_MCP_URL?.trim(),
    ),
  };
}

function authHeaders(config: DelhiveryConfig, json = false): HeadersInit {
  return {
    Authorization: `Token ${config.apiToken}`,
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

function formatNetworkError(error: unknown): string {
  if (!(error instanceof Error)) return "Network error";
  const parts: string[] = [];
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && !seen.has(current) && seen.size < 5) {
    seen.add(current);
    if (current instanceof Error) {
      const extra = current as Error & { code?: string; syscall?: string };
      const detail = [extra.message, extra.code, extra.syscall].filter(Boolean).join(" ");
      if (detail && !parts.includes(detail)) parts.push(detail);
      current = extra.cause;
      continue;
    }
    break;
  }
  return parts.join(" — ") || "Network error";
}

async function delhiveryGet(url: string, config: DelhiveryConfig): Promise<Response> {
  return fetch(url, {
    headers: authHeaders(config),
    signal: AbortSignal.timeout(20_000),
  });
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Delhivery returned invalid JSON (${res.status}): ${text.slice(0, 200)}`);
  }
}

function delhiveryErrorMessage(parsed: Record<string, unknown>, fallback: string): string {
  const pkg = Array.isArray(parsed.packages)
    ? (parsed.packages[0] as Record<string, unknown> | undefined)
    : undefined;
  return (
    (pkg?.remarks as string) ||
    (parsed.remark as string) ||
    (parsed.rmk as string) ||
    (parsed.error as string) ||
    (parsed.message as string) ||
    (parsed.detail as string) ||
    fallback
  );
}

function formatCreateFailure(
  parsed: Record<string, unknown>,
  config: DelhiveryConfig,
  status: number,
): string {
  const rmk = delhiveryErrorMessage(parsed, `HTTP ${status}`);
  if (rmk.toLowerCase().includes("shipment list contains no data")) {
    return (
      `Delhivery still could not read this order. Open Delhivery One → Settings → Pickup Locations ` +
      `and copy the warehouse name exactly into DELHIVERY_PICKUP_LOCATION (now "${config.pickupLocation}"). ` +
      `Do not use the sender name or company legal name unless that is the warehouse name. Restart npm run dev, then retry.`
    );
  }
  return `Delhivery did not create the shipment: ${rmk}`;
}

function pinCodeUrl(baseUrl: string, pincode: string): string {
  return `${baseUrl}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(pincode)}`;
}

function alternateDelhiveryBaseUrl(baseUrl: string): string | null {
  if (baseUrl.includes("staging-express.delhivery.com")) return DELHIVERY_PRODUCTION_BASE_URL;
  if (baseUrl.includes("track.delhivery.com")) return DELHIVERY_STAGING_BASE_URL;
  return null;
}

function flagYes(value: unknown): boolean {
  return String(value ?? "").trim().toUpperCase() === "Y";
}

function flagNo(value: unknown): boolean {
  return String(value ?? "").trim().toUpperCase() === "N";
}

export async function pingDelhiveryApi(config: DelhiveryConfig): Promise<{ ok: boolean; message: string }> {
  const url = pinCodeUrl(config.baseUrl, "500049");
  try {
    const res = await delhiveryGet(url, config);
    if (res.status === 401 || res.status === 403) {
      const otherBase = alternateDelhiveryBaseUrl(config.baseUrl);
      if (otherBase) {
        const otherRes = await delhiveryGet(pinCodeUrl(otherBase, "500049"), {
          ...config,
          baseUrl: otherBase,
        });
        if (otherRes.ok) {
          return {
            ok: false,
            message: `This token works on ${otherBase}, but .env points at ${config.baseUrl}. Live tokens need https://track.delhivery.com. Staging tokens need https://staging-express.delhivery.com. Update DELHIVERY_API_BASE_URL and restart npm run dev.`,
          };
        }
      }
      return {
        ok: false,
        message:
          "Delhivery rejected the API token. A Live token only works on https://track.delhivery.com. After you click Request Live API Token, the previous token stops working — paste the new token into .env and restart npm run dev.",
      };
    }
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, message: `Delhivery ping failed (${res.status}): ${text.slice(0, 160)}` };
    }
    return {
      ok: true,
      message: `Delhivery API reachable (${config.baseUrl}, warehouse ${config.pickupLocation}).`,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return {
        ok: false,
        message: `Could not reach Delhivery at ${config.baseUrl} (timed out after 20s). Staging must be reachable from this machine.`,
      };
    }
    return { ok: false, message: `Could not reach Delhivery: ${formatNetworkError(error)}` };
  }
}

export type DelhiveryPaymentMode = "prepaid" | "cod";

export type DelhiveryPincodeInfo = {
  serviceable: boolean;
  prepaid: boolean;
  cod: boolean;
  city: string | null;
  district: string | null;
  state: string | null;
  hub: string | null;
  message: string;
};

function parseDelhiveryPostal(
  postal: Record<string, unknown>,
): Omit<DelhiveryPincodeInfo, "serviceable" | "prepaid" | "cod" | "message"> {
  const hub = Array.isArray(postal.center)
    ? String((postal.center[0] as { cn?: string } | undefined)?.cn || "").trim()
    : "";
  const city = String(postal.city || "").trim();
  const district = String(postal.district || "").trim();
  const state = String(postal.state || postal.state_code || "").trim();
  return {
    city: city || district || null,
    district: district || null,
    state: state || null,
    hub: hub || null,
  };
}

export async function checkDelhiveryPincode(
  config: DelhiveryConfig,
  pincode: string,
  paymentMode: DelhiveryPaymentMode = "prepaid",
): Promise<DelhiveryPincodeInfo> {
  const pin = pincode.trim();
  const empty = {
    city: null as string | null,
    district: null as string | null,
    state: null as string | null,
    hub: null as string | null,
  };
  const res = await delhiveryGet(pinCodeUrl(config.baseUrl, pin), config);
  const parsed = await readJson(res);
  if (!res.ok) {
    throw new Error(`Delhivery pincode check failed (${res.status}): ${delhiveryErrorMessage(parsed, "unknown error")}`);
  }
  const codes = parsed.delivery_codes as Array<{ postal_code?: Record<string, unknown> }> | undefined;
  const postal = codes?.[0]?.postal_code;
  if (!postal) {
    return {
      serviceable: false,
      prepaid: false,
      cod: false,
      ...empty,
      message: `Delhivery does not service pincode ${pin}.`,
    };
  }
  const place = parseDelhiveryPostal(postal);
  const prepaidFlag = postal.pre_paid ?? postal.prepaid;
  const prepaid = flagNo(prepaidFlag) ? false : flagYes(prepaidFlag) || Boolean(postal.center);
  const cod = flagYes(postal.cash) || flagYes(postal.cod) || prepaid;
  const placeLabel = [place.city, place.state, pin].filter(Boolean).join(", ");
  const serviceable = paymentMode === "cod" ? cod : prepaid || Boolean(postal.center);
  if (!serviceable) {
    return {
      serviceable: false,
      prepaid,
      cod,
      ...place,
      message:
        paymentMode === "cod"
          ? `Pincode ${placeLabel || pin} is not COD-serviceable on Delhivery.`
          : `Pincode ${placeLabel || pin} is not prepaid-serviceable on Delhivery.`,
    };
  }
  return {
    serviceable: true,
    prepaid,
    cod,
    ...place,
    message: [placeLabel, place.hub ? `hub ${place.hub}` : "", paymentMode === "cod" ? "COD" : "Prepaid"]
      .filter(Boolean)
      .join(" · "),
  };
}

export interface DelhiveryCreateResult {
  waybill: string;
  raw: unknown;
}

export async function createDelhiveryShipment(
  config: DelhiveryConfig,
  input: DelhiveryCreateInput,
): Promise<DelhiveryCreateResult> {
  const body = buildDelhiveryShipmentBody({
    ...input,
    pickupLocation: config.pickupLocation,
    clientName: input.clientName ?? config.clientName,
    sellerGstTin: input.sellerGstTin ?? config.sellerGstTin,
    hsnCode: input.hsnCode ?? config.hsnCode,
  });
  // Delhivery splits the raw body on `data=` and JSON-parses the rest.
  // Percent-encoding or `+` for spaces makes that parse fail → "shipment list contains no data".
  const formBody = `format=json&data=${JSON.stringify(body)}`;

  const res = await fetch(`${config.baseUrl}/api/cmu/create.json`, {
    method: "POST",
    headers: {
      ...authHeaders(config),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formBody,
  });

  const parsed = await readJson(res);
  const packages = parsed.packages as Array<Record<string, unknown>> | undefined;
  const pkg = packages?.[0];
  const status = String(pkg?.status ?? parsed.success ?? "").toLowerCase();
  const waybill = (pkg?.waybill as string) || (parsed.waybill as string);
  const failed =
    !res.ok ||
    parsed.success === false ||
    status === "fail" ||
    status === "false" ||
    !waybill;

  if (failed) {
    console.warn("[delhivery] create failed", {
      http: res.status,
      success: parsed.success,
      rmk: parsed.rmk ?? parsed.remark ?? parsed.error,
      packageCount: parsed.package_count,
      pickup: config.pickupLocation,
    });
    throw new Error(formatCreateFailure(parsed, config, res.status));
  }

  return { waybill: String(waybill), raw: parsed };
}

export async function cancelDelhiveryShipment(config: DelhiveryConfig, waybill: string): Promise<void> {
  const wbn = waybill.trim();
  const res = await fetch(`${config.baseUrl}/api/p/edit`, {
    method: "POST",
    headers: authHeaders(config, true),
    body: JSON.stringify({
      waybill: wbn,
      cancellation: "true",
    }),
  });
  const parsed = await readJson(res);
  const rmk = delhiveryErrorMessage(parsed, "").toLowerCase();
  if (rmk.includes("already") && (rmk.includes("cancel") || rmk.includes("return"))) {
    return;
  }
  const failed =
    !res.ok ||
    parsed.success === false ||
    parsed.status === false ||
    parsed.error === true;
  if (failed) {
    throw new Error(`Delhivery did not cancel ${wbn}: ${delhiveryErrorMessage(parsed, `HTTP ${res.status}`)}`);
  }
}

export interface DelhiveryPickupResult {
  pickupId: string | null;
  raw: unknown;
}

function kolkataParts(offsetDays = 0): { date: string; hour: number } {
  const when = new Date(Date.now() + offsetDays * 86_400_000);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(when);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(when),
  );
  return { date, hour };
}

export function nextDelhiveryPickupSlot(pickupTime: string): { pickup_date: string; pickup_time: string } {
  const { hour } = kolkataParts(0);
  const useTomorrow = hour >= 17;
  const { date } = kolkataParts(useTomorrow ? 1 : 0);
  const time = /^\d{2}:\d{2}:\d{2}$/.test(pickupTime) ? pickupTime : "16:00:00";
  return { pickup_date: date, pickup_time: time };
}

export async function requestDelhiveryPickup(
  config: DelhiveryConfig,
  expectedPackageCount = 1,
): Promise<DelhiveryPickupResult> {
  const slot = nextDelhiveryPickupSlot(config.pickupTime);
  const res = await fetch(`${config.baseUrl}/fm/request/new/`, {
    method: "POST",
    headers: authHeaders(config, true),
    body: JSON.stringify({
      pickup_time: slot.pickup_time,
      pickup_date: slot.pickup_date,
      pickup_location: config.pickupLocation,
      expected_package_count: expectedPackageCount,
    }),
  });
  const parsed = await readJson(res);
  if (!res.ok) {
    throw new Error(
      `Delhivery pickup request failed (${res.status}): ${delhiveryErrorMessage(parsed, "unknown error")}`,
    );
  }
  const pickupId = parsed.pickup_id != null ? String(parsed.pickup_id) : null;
  return { pickupId, raw: parsed };
}

export interface DelhiveryTrackScan {
  status: string;
  location: string | null;
  at: string | null;
  instructions: string | null;
}

export interface DelhiveryTrackResult {
  waybill: string;
  status: string;
  origin: string | null;
  destination: string | null;
  orderNumber: string | null;
  scans: DelhiveryTrackScan[];
  raw: unknown;
}

function parseDelhiveryTrackPayload(
  parsed: Record<string, unknown>,
  fallbackId: string,
): DelhiveryTrackResult | null {
  if (parsed.Error) return null;
  const rows = parsed.ShipmentData as Array<{ Shipment?: Record<string, unknown> }> | undefined;
  const shipment = rows?.[0]?.Shipment;
  if (!shipment) return null;
  const statusObj = (shipment.Status as Record<string, unknown> | undefined) ?? {};
  const scansRaw = (shipment.Scans as Array<{ ScanDetail?: Record<string, unknown> }> | undefined) ?? [];
  const scans: DelhiveryTrackScan[] = scansRaw.map((row) => {
    const detail = row.ScanDetail ?? {};
    return {
      status: String(detail.Scan || detail.Instructions || ""),
      location: (detail.ScannedLocation as string) || null,
      at: (detail.ScanDateTime as string) || null,
      instructions: (detail.Instructions as string) || null,
    };
  });
  const orderNumber = String(
    shipment.ReferenceNo || shipment.OrderID || shipment.OID || shipment.OrderNo || "",
  ).trim();
  return {
    waybill: String(shipment.AWB || fallbackId),
    status: String(statusObj.Status || "Unknown"),
    origin: (shipment.Origin as string) || null,
    destination: (shipment.Destination as string) || null,
    orderNumber: orderNumber || null,
    scans,
    raw: parsed,
  };
}

async function fetchDelhiveryPackageJson(
  config: DelhiveryConfig,
  extra: Record<string, string>,
): Promise<DelhiveryTrackResult | null> {
  const params = new URLSearchParams({ token: config.apiToken, ...extra });
  const res = await fetch(`${config.baseUrl}/api/v1/packages/json/?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  const parsed = await readJson(res);
  if (!res.ok) return null;
  return parseDelhiveryTrackPayload(parsed, extra.waybill || extra.ref_ids || "");
}

export async function trackDelhiveryShipment(
  config: DelhiveryConfig,
  query: string,
): Promise<DelhiveryTrackResult> {
  const q = query.trim();
  const looksLikeAwb = /^\d{11,}$/.test(q);
  const attempts: Array<Record<string, string>> = looksLikeAwb
    ? [{ waybill: q }, { ref_ids: q }]
    : [{ ref_ids: q }, { waybill: q }];
  for (const extra of attempts) {
    const hit = await fetchDelhiveryPackageJson(config, extra);
    if (hit && (hit.status || hit.scans.length || hit.waybill)) return hit;
  }
  throw new Error(`Delhivery has no tracking data for ${q}.`);
}

function packingSlipPdfLink(parsed: Record<string, unknown>): string | null {
  const packages = parsed.packages as Array<Record<string, unknown>> | undefined;
  const pkg = packages?.[0];
  const link =
    (pkg?.pdf_download_link as string) ||
    (pkg?.pdf_download_lnk as string) ||
    (parsed.pdf_download_link as string) ||
    (parsed.pdf_download_lnk as string) ||
    null;
  return typeof link === "string" && link.trim() ? link.trim() : null;
}

export async function fetchDelhiveryPackingSlipUrl(
  config: DelhiveryConfig,
  waybill: string,
): Promise<string | null> {
  const wbn = waybill.trim();
  if (!wbn) return null;
  // Without pdf=true Delhivery returns layout JSON only (no downloadable PDF URL).
  const url = `${config.baseUrl}/api/p/packing_slip?wbns=${encodeURIComponent(wbn)}&pdf=true`;
  const res = await fetch(url, {
    headers: authHeaders(config),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    console.warn("[delhivery] packing slip HTTP", res.status, wbn);
    return null;
  }
  try {
    const parsed = await readJson(res);
    const link = packingSlipPdfLink(parsed);
    if (!link) {
      console.warn("[delhivery] packing slip missing pdf link", {
        wbn,
        keys: Object.keys((parsed.packages as unknown[])?.[0] || parsed || {}),
      });
    }
    return link;
  } catch (error) {
    console.warn("[delhivery] packing slip parse failed", error);
    return null;
  }
}

export interface DelhiveryCostEstimateInput {
  md: "E" | "S";
  cgm: number;
  o_pin: string | number;
  d_pin: string | number;
  ss?: string;
  pt?: string;
  l?: number;
  b?: number;
  h?: number;
  ipkg_type?: string;
}

export interface DelhiveryCostEstimateResult {
  totalAmount: number;
  grossAmount?: number;
  freightCharge?: number;
  peakCharge?: number;
  fuelSurcharge?: number;
  gstAmount?: number;
  raw: unknown;
}

export async function calculateDelhiveryShippingCost(
  config: DelhiveryConfig,
  input: DelhiveryCostEstimateInput,
): Promise<DelhiveryCostEstimateResult> {
  const params = new URLSearchParams({
    md: input.md,
    cgm: String(Math.round(input.cgm || 0)),
    o_pin: String(input.o_pin).trim(),
    d_pin: String(input.d_pin).trim(),
    ss: input.ss || "Delivered",
    pt: input.pt || "Pre-paid",
  });

  if (input.l != null && input.l > 0) params.append("l", String(Math.round(input.l)));
  if (input.b != null && input.b > 0) params.append("b", String(Math.round(input.b)));
  if (input.h != null && input.h > 0) params.append("h", String(Math.round(input.h)));
  if (input.ipkg_type) params.append("ipkg_type", input.ipkg_type);

  const url = `${config.baseUrl}/api/kinko/v1/invoice/charges/.json?${params.toString()}`;
  const res = await fetch(url, {
    headers: authHeaders(config),
    signal: AbortSignal.timeout(15_000),
  });

  let parsed: any;
  try {
    const text = await res.text();
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Delhivery cost API returned non-JSON response (HTTP ${res.status})`);
  }

  if (!res.ok) {
    throw new Error(`Delhivery rate API error (${res.status}): ${delhiveryErrorMessage(parsed, "Failed to get rate")}`);
  }

  const item = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!item || typeof item !== "object") {
    throw new Error("Delhivery rate API returned empty or invalid response");
  }

  const totalAmount = Number(
    item.total_amount ??
      item.gross_amount ??
      item.total ??
      item.rate ??
      item.charge_breakup?.total_amount ??
      0,
  );

  const breakup = item.charge_breakup && typeof item.charge_breakup === "object" ? item.charge_breakup : {};
  const numOrUndef = (value: unknown) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  };
  const grossAmount = numOrUndef(item.gross_amount);
  const freightCharge = numOrUndef(breakup.freight_charge ?? breakup.A ?? item.freight_charge);
  const peakCharge = numOrUndef(breakup.peak_charge ?? breakup.peak_surcharge);
  const fuelSurcharge = numOrUndef(
    breakup.fuel_surcharge ?? breakup.diesel_surcharge ?? breakup.FS,
  );
  const gstAmount = numOrUndef(breakup.gst_amount ?? breakup.GST ?? item.tax);

  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error("Delhivery rate API returned invalid or zero total amount");
  }

  return {
    totalAmount,
    grossAmount,
    freightCharge,
    peakCharge,
    fuelSurcharge,
    gstAmount,
    raw: parsed,
  };
}

export async function getDelhiveryTat(
  config: DelhiveryConfig,
  input: DelhiveryTatInput,
): Promise<DelhiveryTatResult> {
  const originPin = String(input.originPin ?? "").trim();
  const destPin = String(input.destPin ?? "").trim();

  if (!originPin || !destPin) {
    throw new Error("Origin and destination pincodes are required for Delhivery TAT calculation.");
  }

  const params = new URLSearchParams({
    origin_pin: originPin,
    destination_pin: destPin,
    mot: input.mot || "S",
    pdt: input.pdt || "B2C",
  });

  if (input.expectedPickupDate) {
    params.append("expected_pickup_date", input.expectedPickupDate);
  }

  const url = `${config.baseUrl}/api/dc/expected_tat?${params.toString()}`;
  const res = await fetch(url, {
    headers: authHeaders(config),
    signal: AbortSignal.timeout(15_000),
  });

  const parsed = await readJson(res);
  if (!res.ok || parsed.success === false) {
    const errorMsg = String(parsed.msg || parsed.message || `HTTP ${res.status}`);
    throw new Error(`Delhivery TAT error: ${errorMsg}`);
  }

  const data = (parsed.data as Record<string, unknown>) || {};
  const tat = Number(data.tat ?? 0);
  const expectedDeliveryDate = (data.expected_delivery_date as string) || null;

  return {
    tat,
    expectedDeliveryDate,
    raw: parsed,
  };
}

export async function updateDelhiveryEwayBill(
  config: DelhiveryConfig,
  waybill: string,
  items: DelhiveryEwayBillItem[],
): Promise<{ success: boolean; message: string; raw: unknown }> {
  const wbn = waybill.trim();
  if (!wbn) throw new Error("Waybill number is required for E-Way Bill update.");

  const url = `${config.baseUrl}/api/rest/ewaybill/${encodeURIComponent(wbn)}/`;
  const res = await fetch(url, {
    method: "PUT",
    headers: authHeaders(config, true),
    body: JSON.stringify({ data: items }),
    signal: AbortSignal.timeout(15_000),
  });

  const parsed = await readJson(res);
  const success = res.ok && parsed.success !== false;
  const message = String(parsed.message || (success ? "E-Way Bill updated successfully" : "E-Way Bill update failed"));

  if (!success) {
    throw new Error(`Delhivery E-Way Bill update error: ${message}`);
  }

  return {
    success: true,
    message,
    raw: parsed,
  };
}

export async function editDelhiveryShipment(
  config: DelhiveryConfig,
  waybill: string,
  updates: DelhiveryEditShipmentInput,
): Promise<{ success: boolean; raw: unknown }> {
  const wbn = waybill.trim();
  if (!wbn) throw new Error("Waybill number is required to edit shipment.");

  const body: Record<string, unknown> = {
    waybill: wbn,
  };

  if (updates.name) body.name = updates.name.trim();
  if (updates.add) body.add = updates.add.trim();
  if (updates.phone) {
    body.phone = Array.isArray(updates.phone)
      ? updates.phone
      : [String(updates.phone).replace(/\D/g, "").slice(-10)];
  }
  if (updates.pin) body.pin = updates.pin.trim();
  if (updates.weight != null) body.weight = Number(updates.weight);
  if (updates.shipmentLength != null) body.shipment_length = Number(updates.shipmentLength);
  if (updates.shipmentWidth != null) body.shipment_width = Number(updates.shipmentWidth);
  if (updates.shipmentHeight != null) body.shipment_height = Number(updates.shipmentHeight);

  const res = await fetch(`${config.baseUrl}/api/p/edit`, {
    method: "POST",
    headers: authHeaders(config, true),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

  const parsed = await readJson(res);
  const failed = !res.ok || parsed.success === false || parsed.status === false || parsed.error === true;

  if (failed) {
    throw new Error(`Delhivery edit shipment failed for ${wbn}: ${delhiveryErrorMessage(parsed, `HTTP ${res.status}`)}`);
  }

  return {
    success: true,
    raw: parsed,
  };
}

export async function fetchDelhiveryBulkWaybills(
  config: DelhiveryConfig,
  count = 1,
): Promise<{ waybills: string[]; raw: unknown }> {
  const safeCount = Math.min(Math.max(1, count), 500);
  const url = `${config.baseUrl}/waybill/api/bulk/json/?token=${encodeURIComponent(config.apiToken)}&count=${safeCount}`;

  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });

  const parsed = await readJson(res);
  if (!res.ok) {
    throw new Error(`Delhivery bulk waybill request failed: ${delhiveryErrorMessage(parsed, `HTTP ${res.status}`)}`);
  }

  // Response can be array of waybill numbers or object containing waybills
  let waybills: string[] = [];
  if (Array.isArray(parsed)) {
    waybills = parsed.map(String);
  } else if (Array.isArray(parsed.packages)) {
    waybills = parsed.packages.map((pkg: any) => String(pkg.waybill || pkg));
  }

  return {
    waybills,
    raw: parsed,
  };
}

export async function downloadDelhiveryDocument(
  config: DelhiveryConfig,
  waybills: string[],
): Promise<{ url?: string; raw: unknown }> {
  const wbns = waybills.map((w) => w.trim()).filter(Boolean).join(",");
  if (!wbns) throw new Error("At least one waybill is required to download document.");

  const url = `${config.baseUrl}/api/p/packing_slip?wbns=${encodeURIComponent(wbns)}&pdf=true`;
  const res = await fetch(url, {
    headers: authHeaders(config),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    throw new Error(`Failed to download Delhivery document (HTTP ${res.status})`);
  }

  const parsed = await readJson(res);
  const link = packingSlipPdfLink(parsed) || undefined;

  return {
    url: link,
    raw: parsed,
  };
}


