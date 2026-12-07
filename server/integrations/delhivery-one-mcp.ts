import { randomUUID } from "crypto";

export interface DelhiveryPickupLocation {
  name: string;
  address: string;
  addressLine1: string;
  city: string;
  state: string;
  pin: string;
  phone: string;
  contactPerson: string;
  status: string;
  facilityCode: string | null;
}

export interface DelhiveryPickupLocationsResult {
  locations: DelhiveryPickupLocation[];
  source: "mcp" | "env";
  message?: string;
}

export type DelhiveryClientMode = "c2c" | "b2b";

export interface DelhiveryClientMapping {
  id: string;
  serviceType: string;
  hqClientId: string;
  name: string;
  username: string | null;
  mode: DelhiveryClientMode;
  mappingStatus: string;
  disabled: boolean;
}

interface D1McpConfig {
  clientId: string;
  clientSecret: string;
  authUrl: string;
  realm: string;
  clientCms: string;
  mcpUrl: string;
  userEmail: string;
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let cachedLocations: { at: number; result: DelhiveryPickupLocationsResult } | null = null;
let cachedClients: { at: number; clients: DelhiveryClientMapping[] } | null = null;

const LOCATIONS_TTL_MS = 60_000;
const CLIENTS_TTL_MS = 120_000;

function envTrim(name: string): string {
  return process.env[name]?.trim() || "";
}

export function getDelhiveryOneMcpConfig(): D1McpConfig | null {
  const clientId = envTrim("D1_CLIENT_ID");
  const clientSecret = envTrim("D1_CLIENT_SECRET");
  const authUrl = envTrim("D1_AUTH_URL");
  const realm = envTrim("D1_REALM");
  const clientCms = envTrim("D1_CLIENT_CMS");
  const mcpUrl = envTrim("D1_MCP_URL");
  if (!clientId || !clientSecret || !authUrl || !realm || !clientCms || !mcpUrl) return null;
  if (!authUrl.startsWith("https://") || !mcpUrl.startsWith("https://")) return null;
  return {
    clientId,
    clientSecret,
    authUrl: authUrl.replace(/\/$/, ""),
    realm,
    clientCms,
    mcpUrl,
    userEmail: envTrim("D1_USER_EMAIL") || "--",
  };
}

export function delhiveryOneMcpConfigured(): boolean {
  return Boolean(getDelhiveryOneMcpConfig());
}

function parseSseOrJson(text: string): Record<string, unknown> {
  for (const line of text.split("\n")) {
    if (line.startsWith("data: ")) {
      return JSON.parse(line.slice(6)) as Record<string, unknown>;
    }
  }
  return JSON.parse(text) as Record<string, unknown>;
}

async function mintD1AccessToken(config: D1McpConfig): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 30_000) {
    return cachedToken.value;
  }
  const tokenUrl = `${config.authUrl}/realms/${config.realm}/protocol/openid-connect/token`;
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const parsed = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !parsed.access_token) {
    throw new Error(`Delhivery One sign-in failed (${res.status}).`);
  }
  cachedToken = {
    value: parsed.access_token,
    expiresAt: Date.now() + (parsed.expires_in ?? 300) * 1000,
  };
  return parsed.access_token;
}

async function callD1McpTool(
  config: D1McpConfig,
  name: string,
  arguments_: Record<string, unknown>,
  hqClientId?: string | null,
): Promise<unknown> {
  const token = await mintD1AccessToken(config);
  const clientHeader = (hqClientId || "").trim() || config.clientCms;
  const res = await fetch(config.mcpUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "x-hq-client-id": clientHeader,
      "X-UCP-User-Email": config.userEmail,
      "X-UCP-Realm": config.realm,
      "X-Request-ID": randomUUID(),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: arguments_ },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Delhivery One MCP returned HTTP ${res.status}.`);
  }
  const payload = parseSseOrJson(text);
  const error = payload.error as { message?: string } | undefined;
  if (error?.message) throw new Error(error.message);
  const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean } | undefined;
  const content = result?.content?.[0]?.text;
  if (!content) return result ?? payload;
  if (result?.isError) throw new Error(content);
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return content;
  }
}

function modeFromServiceType(serviceType: string, name: string): DelhiveryClientMode {
  const st = serviceType.toUpperCase();
  const label = name.toUpperCase();
  if (st === "LTL" || st.includes("B2B") || label.includes("B2B")) return "b2b";
  return "c2c";
}

function normalizeClientMapping(row: unknown): DelhiveryClientMapping | null {
  const rec = asRecord(row);
  if (!rec) return null;
  const mapping = asRecord(rec.mapping_data);
  const hqClientId =
    asString(rec.hq_client_id) ||
    asString(mapping?.uuid) ||
    asString(rec.uuid);
  if (!hqClientId) return null;
  const name =
    asString(rec.hq_client_name) ||
    asString(mapping?.client_name) ||
    asString(rec.client_name) ||
    hqClientId;
  const serviceType = asString(rec.service_type) || "DOMESTIC";
  return {
    id: asString(rec.id) || hqClientId,
    serviceType,
    hqClientId,
    name,
    username: asString(mapping?.username) || null,
    mode: modeFromServiceType(serviceType, name),
    mappingStatus: asString(rec.mapping_status) || "UNKNOWN",
    disabled: Boolean(rec.disabled),
  };
}

export async function listDelhiveryClientMappings(options?: {
  force?: boolean;
}): Promise<DelhiveryClientMapping[]> {
  if (!options?.force && cachedClients && Date.now() - cachedClients.at < CLIENTS_TTL_MS) {
    return cachedClients.clients;
  }
  const mcp = getDelhiveryOneMcpConfig();
  if (!mcp) return [];
  try {
    const payload = await callD1McpTool(mcp, "list-client-mappings", {});
    const rows = extractSearchResults(payload);
    const clients = rows
      .map(normalizeClientMapping)
      .filter((row): row is DelhiveryClientMapping => row != null && !row.disabled);
    cachedClients = { at: Date.now(), clients };
    return clients;
  } catch (error) {
    console.warn("[delhivery] list-client-mappings failed", error instanceof Error ? error.message : error);
    return cachedClients?.clients || [];
  }
}

export async function resolveDelhiveryHqClientId(mode: DelhiveryClientMode): Promise<string | null> {
  const clients = await listDelhiveryClientMappings();
  const match = clients.find((row) => row.mode === mode);
  if (match?.hqClientId) return match.hqClientId;
  const mcp = getDelhiveryOneMcpConfig();
  return mcp?.clientCms || null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function normalizeFacility(row: unknown): DelhiveryPickupLocation | null {
  const rec = asRecord(row);
  if (!rec) return null;
  const address = asRecord(rec.address);
  const name = asString(rec.facility_name) || asString(rec.name) || asString(address?.facility_name);
  if (!name) return null;
  const addressLine1 =
    asString(address?.address_line1) || asString(rec.address_line1) || asString(rec.address);
  const city = asString(address?.city) || asString(rec.city);
  const state = asString(address?.state) || asString(rec.state);
  const pin = asString(address?.pin_code) || asString(rec.pin_code) || asString(rec.pin);
  const phone = asString(address?.phone) || asString(rec.phone);
  const contactPerson = asString(address?.contact_person) || asString(rec.contact_person);
  const line = [addressLine1, city, state, pin].filter(Boolean).join(", ");
  return {
    name,
    address: line,
    addressLine1,
    city,
    state,
    pin,
    phone,
    contactPerson,
    status: asString(rec.status) || "ACTIVE",
    facilityCode: asString(rec.facility_code) || null,
  };
}

function extractFacilities(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const rec = asRecord(payload);
  if (!rec) return [];
  if (Array.isArray(rec.results)) return rec.results;
  if (Array.isArray(rec.data)) return rec.data;
  if (Array.isArray(rec.locations)) return rec.locations;
  return [];
}

async function listPickupLocationsFromMcp(
  config: D1McpConfig,
  hqClientId?: string | null,
): Promise<DelhiveryPickupLocation[]> {
  const rows: DelhiveryPickupLocation[] = [];
  const seen = new Set<string>();
  const pageSize = 50;
  for (let page = 1; page <= 10; page += 1) {
    const payload = await callD1McpTool(
      config,
      "list-pickup-locations",
      {
        search_on: ["facility_name"],
        search_term: "",
        page_size: pageSize,
        page,
        field: "created_at",
        direction: "DESC",
        op: "GTE",
        value: "2000-01-01T00:00:00+05:30",
        range_updated_at_op: "GTE",
        range_updated_at_value: "2000-01-01T00:00:00+05:30",
        search_type: "CONTAINS",
        filter_facility_status: ["ACTIVE"],
      },
      hqClientId,
    );
    const batch = extractFacilities(payload)
      .map(normalizeFacility)
      .filter((row): row is DelhiveryPickupLocation => Boolean(row));
    for (const loc of batch) {
      const key = loc.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(loc);
    }
    if (batch.length < pageSize) break;
  }
  return rows;
}

function envFallbackLocation(): DelhiveryPickupLocation | null {
  const name = envTrim("DELHIVERY_PICKUP_LOCATION");
  if (!name) return null;
  return {
    name,
    address: "",
    addressLine1: "",
    city: "",
    state: "",
    pin: "",
    phone: "",
    contactPerson: "",
    status: "ACTIVE",
    facilityCode: null,
  };
}

export async function listDelhiveryPickupLocations(options?: {
  hqClientId?: string | null;
  bypassCache?: boolean;
}): Promise<DelhiveryPickupLocationsResult> {
  const hqClientId = (options?.hqClientId || "").trim() || null;
  if (!options?.bypassCache && !hqClientId && cachedLocations && Date.now() - cachedLocations.at < LOCATIONS_TTL_MS) {
    return cachedLocations.result;
  }
  const mcp = getDelhiveryOneMcpConfig();
  if (mcp) {
    try {
      const locations = await listPickupLocationsFromMcp(mcp, hqClientId);
      const result: DelhiveryPickupLocationsResult = {
        locations,
        source: "mcp",
        message: locations.length
          ? undefined
          : "Delhivery One returned no active pickup locations for this account.",
      };
      if (!hqClientId) cachedLocations = { at: Date.now(), result };
      return result;
    } catch (error) {
      console.warn("[delhivery] MCP pickup locations failed", error instanceof Error ? error.message : error);
    }
  }
  const fallback = envFallbackLocation();
  const result: DelhiveryPickupLocationsResult = {
    locations: fallback ? [fallback] : [],
    source: "env",
    message: mcp
      ? "Could not load pickup locations from Delhivery One. Using the warehouse name in .env."
      : "Add Delhivery One MCP credentials to .env so Hub can list registered pickup locations.",
  };
  cachedLocations = { at: Date.now(), result };
  return result;
}

export type DelhiveryOneTrackScan = {
  status: string;
  location: string | null;
  at: string | null;
  instructions: string | null;
};

export type DelhiveryOneTrackResult = {
  awb: string;
  status: string;
  origin: string | null;
  destination: string | null;
  orderNumber: string | null;
  scans: DelhiveryOneTrackScan[];
};

function locationFromStatus(status: string): string | null {
  const match = status.match(/\bat\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function extractSearchResults(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const rec = asRecord(payload);
  if (!rec) return [];
  if (Array.isArray(rec.results)) return rec.results;
  if (Array.isArray(rec.shipment_list)) return rec.shipment_list;
  const data = asRecord(rec.data);
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.shipment_list)) return data.shipment_list;
  return [];
}

function cityFromAddress(value: unknown): string {
  const rec = asRecord(value);
  if (!rec) return "";
  return asString(rec.city) || asString(rec.pin_code);
}

export type DelhiveryOneListedShipment = {
  awb: string;
  orderNumber: string | null;
  status: string;
  paymentMode: string | null;
  shippingMode: string | null;
  productDescription: string | null;
  pickupLocationName: string | null;
  weightKg: number;
  pieces: number;
  codAmount: number | null;
  grandTotal: number | null;
  currency: string;
  senderName: string;
  senderPhone: string;
  senderAddress: string;
  senderCity: string;
  senderState: string;
  senderPincode: string;
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
  receiverCity: string;
  receiverState: string;
  receiverPincode: string;
  manifestedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

function addressLine(value: unknown): {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
} {
  const rec = asRecord(value) || {};
  const first = asString(rec.first_name);
  const last = asString(rec.last_name);
  const name = [first, last].filter(Boolean).join(" ").trim();
  const line1 = asString(rec.address_line1);
  const line2 = asString(rec.address_line2);
  return {
    name,
    phone: asString(rec.phone),
    address: [line1, line2].filter(Boolean).join(", "),
    city: asString(rec.city),
    state: asString(rec.state),
    pin: asString(rec.pin_code),
  };
}

function weightKgFromRow(row: Record<string, unknown>): number {
  const boxes = Array.isArray(row.box_list) ? row.box_list : [];
  const firstBox = asRecord(boxes[0]);
  const raw =
    Number(row.client_total_weight) ||
    Number(firstBox?.weight) ||
    0;
  if (!Number.isFinite(raw) || raw <= 0) return 0.5;
  const unit = asString(firstBox?.weight_unit).toUpperCase();
  if (unit === "GM" || unit === "G" || raw >= 20) return Math.round((raw / 1000) * 1000) / 1000;
  return raw;
}

function moneyFromRow(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function awbFromSaleOrder(data: Record<string, unknown>): string {
  const direct = asString(data.awb_number) || asString(data.master_wbn_number);
  if (direct) return direct;
  const boxMap = asRecord(data.box_map);
  if (boxMap) {
    for (const value of Object.values(boxMap)) {
      const box = asRecord(value);
      const awb = asString(box?.awb_number);
      if (awb) return awb;
    }
  }
  const boxes = Array.isArray(data.box_list) ? data.box_list : [];
  for (const value of boxes) {
    const box = asRecord(value);
    const awb = asString(box?.awb_number);
    if (awb) return awb;
  }
  return "";
}

function mapListedShipment(row: Record<string, unknown>): DelhiveryOneListedShipment | null {
  const orderNumber = asString(row.order_number) || asString(row.channel_order_id) || null;
  const awb = asString(row.awb_number) || asString(row.master_wbn_number) || awbFromSaleOrder(row);
  // Include pending / awaiting-label orders that do not have an AWB yet.
  const trackingKey = awb || (orderNumber ? `ORD-${orderNumber}` : "");
  if (!trackingKey) return null;
  const origin = addressLine(row.origin_address);
  const seller = addressLine(row.seller_address);
  const shipping = addressLine(row.shipping_address);
  const senderName =
    asString(row.seller_name) ||
    seller.name ||
    origin.name ||
    asString(row.pickup_location_name) ||
    asString(row.origin_address_first_name) ||
    "Delhivery shipper";
  const receiverName =
    shipping.name ||
    [asString(row.customer_first_name), asString(row.customer_last_name)].filter(Boolean).join(" ") ||
    [asString(row.shipping_address_first_name), asString(row.shipping_address_last_name)]
      .filter(Boolean)
      .join(" ") ||
    asString(row.consignee_name) ||
    "Consignee";
  const pieces = Math.max(1, Number(row.box_count) || Number(row.item_quantity) || Number(row.quantity_ordered) || 1);
  const firstBox = asRecord(Array.isArray(row.box_list) ? row.box_list[0] : null);
  const shippingMode =
    asString(firstBox?.shipping_mode) || asString(row.shipping_mode) || null;
  return {
    awb: trackingKey,
    orderNumber,
    status:
      asString(row.unmapped_shipment_status) ||
      asString(row.shipment_status) ||
      (awb ? "Manifested" : "PENDING"),
    paymentMode: asString(row.payment_mode) || null,
    shippingMode,
    productDescription: asString(row.product_description) || null,
    pickupLocationName: asString(row.pickup_location_name) || null,
    weightKg: weightKgFromRow(row),
    pieces,
    codAmount: moneyFromRow(row.cod_amount),
    grandTotal: moneyFromRow(row.grand_total_value) ?? moneyFromRow(row.total_order_value),
    currency: asString(row.currency) || "INR",
    senderName,
    senderPhone:
      seller.phone ||
      origin.phone ||
      asString(row.origin_address_phone_number) ||
      "0000000000",
    senderAddress:
      seller.address ||
      origin.address ||
      asString(row.origin_address_address_line) ||
      asString(row.pickup_location_name) ||
      "Pickup location",
    senderCity: seller.city || origin.city || asString(row.origin_address_city),
    senderState: seller.state || origin.state || asString(row.origin_address_state),
    senderPincode: seller.pin || origin.pin || asString(row.origin_address_pin_code),
    receiverName,
    receiverPhone:
      shipping.phone ||
      asString(row.customer_phone) ||
      asString(row.shipping_address_phone_number) ||
      "0000000000",
    receiverAddress:
      shipping.address ||
      asString(row.shipping_address_address_line) ||
      [shipping.city, shipping.state, shipping.pin].filter(Boolean).join(", ") ||
      asString(row.destination) ||
      "Consignee address",
    receiverCity:
      shipping.city || asString(row.consignee_city) || asString(row.shipping_address_city),
    receiverState: shipping.state || asString(row.shipping_address_state),
    receiverPincode:
      shipping.pin || asString(row.consignee_pincode) || asString(row.shipping_address_pin_code),
    manifestedAt: partnerEpochText(row.manifest_at),
    createdAt:
      partnerEpochText(row.created_at) ||
      partnerEpochText(row.source_order_created_at),
    updatedAt: partnerEpochText(row.updated_at),
  };
}

/** Delhivery often returns 0 for unset timestamps — treat those as missing. */
function partnerEpochText(value: unknown): string | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (Number.isFinite(n) && n <= 0) return null;
  const text = String(value).trim();
  return text && text !== "0" ? text : null;
}

function extractSaleOrderResults(payload: unknown): unknown[] {
  const rec = asRecord(payload);
  if (!rec) return [];
  const data = asRecord(rec.data);
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(rec.results)) return rec.results;
  return [];
}

const EARLY_SALE_ORDER_STATUSES = [
  "READY_TO_SHIP",
  "READY_FOR_PICKUP",
  "PENDING",
  "AWAITING_LABEL",
  "CREATED",
] as const;

const SALE_ORDER_DETAIL_FIELDS = [
  "id",
  "order_number",
  "payment_mode",
  "shipping_mode",
  "cod_amount",
  "total_order_value",
  "shipment_status",
  "shipment_type",
  "quantity_ordered",
  "box_count",
  "pickup_location_name",
  "shipping_address_first_name",
  "shipping_address_last_name",
  "shipping_address_phone_number",
  "shipping_address_address_line",
  "shipping_address_city",
  "shipping_address_state",
  "shipping_address_pin_code",
  "origin_address_first_name",
  "origin_address_phone_number",
  "origin_address_address_line",
  "origin_address_city",
  "origin_address_state",
  "origin_address_pin_code",
  "box_map",
  "awb_number",
  "master_wbn_number",
  "product_description",
  "seller_name",
  "unmapped_shipment_status",
  "source_order_created_at",
  "created_at",
  "updated_at",
  "manifest_at",
];

const SALE_ORDER_LIST_FIELDS = [
  "id",
  "order_number",
  "payment_mode",
  "shipping_mode",
  "cod_amount",
  "total_order_value",
  "shipment_status",
  "quantity_ordered",
  "box_count",
  "awb_number",
  "master_wbn_number",
  "manifest_at",
  "shipped_at",
  "pickup_at",
  "source_order_created_at",
  "created_at",
  "updated_at",
  "pickup_location_name",
];

async function fetchSaleOrderDetail(
  config: D1McpConfig,
  saleOrderId: string,
  summary: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    const detailPayload = await callD1McpTool(config, "get-sale-order", {
      sale_order_id: saleOrderId,
      selected_fields: SALE_ORDER_DETAIL_FIELDS,
    });
    const detailRec = asRecord(detailPayload);
    const data = asRecord(detailRec?.data) || detailRec;
    if (data) return { ...summary, ...data };
  } catch {
    // Fall back to list summary.
  }
  return summary;
}

async function fetchShipmentRowByAwb(
  config: D1McpConfig,
  awb: string,
): Promise<Record<string, unknown> | null> {
  if (!awb || awb.startsWith("ORD-")) return null;
  try {
    const payload = await callD1McpTool(config, "get-shipment-details-by-awb", {
      awb_number: awb,
    });
    return asRecord(payload) || asRecord(asRecord(payload)?.data) || null;
  } catch {
    return null;
  }
}

async function mapSaleOrderSummary(
  config: D1McpConfig,
  summary: Record<string, unknown>,
): Promise<DelhiveryOneListedShipment | null> {
  const saleOrderId = asString(summary.id);
  const awbHint =
    asString(summary.awb_number) ||
    asString(summary.master_wbn_number) ||
    awbFromSaleOrder(summary);
  // Prefer shipment detail — READY_FOR_PICKUP rows often miss shipment-search but
  // resolve cleanly by AWB with addresses + correct status.
  if (awbHint) {
    const byAwb = await fetchShipmentRowByAwb(config, awbHint);
    if (byAwb) {
      const mapped = mapListedShipment({ ...summary, ...byAwb });
      if (mapped) return mapped;
    }
  }
  let detail = summary;
  if (saleOrderId) {
    detail = await fetchSaleOrderDetail(config, saleOrderId, summary);
  }
  if (!asString(detail.awb_number) && awbHint) {
    detail = { ...detail, awb_number: awbHint };
  }
  return mapListedShipment(detail);
}

/** Early-stage Delhivery orders (Ready to ship / Ready for pickup / Pending). */
async function listDelhiveryOneEarlySaleOrders(options: {
  pageSize: number;
  maxPages: number;
}): Promise<DelhiveryOneListedShipment[]> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return [];
  const out: DelhiveryOneListedShipment[] = [];
  const seen = new Set<string>();
  const pages = Math.min(6, Math.max(1, options.maxPages));

  for (const status of EARLY_SALE_ORDER_STATUSES) {
    for (let page = 1; page <= pages; page += 1) {
      let batch: unknown[] = [];
      try {
        const payload = await callD1McpTool(config, "list-sale-orders-es", {
          page_size: options.pageSize,
          page,
          op: "GTE",
          value: 0,
          field: "source_order_created_at",
          direction: "DESC",
          search_term: "",
          filter_shipment_type: ["FORWARD"],
          filter_shipment_status: [status],
          selected_fields: SALE_ORDER_LIST_FIELDS,
        });
        batch = extractSaleOrderResults(payload);
      } catch {
        break;
      }
      if (batch.length === 0) break;

      for (const raw of batch) {
        const summary = asRecord(raw);
        if (!summary) continue;
        const mapped = await mapSaleOrderSummary(config, summary);
        if (!mapped || seen.has(mapped.awb)) continue;
        seen.add(mapped.awb);
        out.push(mapped);
      }
      if (batch.length < options.pageSize) break;
    }
  }
  return out;
}

async function listDelhiveryOneSaleOrders(options: {
  days: number;
  pageSize: number;
  maxPages: number;
}): Promise<DelhiveryOneListedShipment[]> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return [];
  const out: DelhiveryOneListedShipment[] = [];
  const seen = new Set<string>();
  const pages = Math.min(8, options.maxPages);

  for (let page = 1; page <= pages; page += 1) {
    const payload = await callD1McpTool(config, "list-sale-orders-es", {
      page_size: options.pageSize,
      page,
      op: "GTE",
      value: 0,
      field: "source_order_created_at",
      direction: "DESC",
      search_term: "",
      filter_shipment_type: ["FORWARD"],
      selected_fields: SALE_ORDER_LIST_FIELDS,
    });
    const batch = extractSaleOrderResults(payload);
    if (batch.length === 0) break;

    for (const raw of batch) {
      const summary = asRecord(raw);
      if (!summary) continue;
      const shippedAt = Number(summary.shipped_at || 0);
      const status = asString(summary.shipment_status).toUpperCase();
      const isEarly =
        shippedAt <= 0 ||
        /READY|PENDING|AWAITING|CREATED|MANIFEST/.test(status) ||
        !status;
      // Skip already-shipped bulk here — shipment-search covers them.
      if (!isEarly) continue;
      const mapped = await mapSaleOrderSummary(config, summary);
      if (!mapped || seen.has(mapped.awb)) continue;
      seen.add(mapped.awb);
      out.push(mapped);
    }
    if (batch.length < options.pageSize) break;
  }
  return out;
}

function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T00:00:00+05:30`;
}

const EPOCH_IST = "2000-01-01T00:00:00+05:30";

/** All Delhivery One forward shipments in range, including READY_TO_SHIP / not yet picked. */
export async function listDelhiveryOneShipments(options?: {
  days?: number;
  pageSize?: number;
  maxPages?: number;
}): Promise<DelhiveryOneListedShipment[]> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return [];
  const days = Math.min(365, Math.max(1, options?.days ?? 90));
  const pageSize = Math.min(100, Math.max(10, options?.pageSize ?? 50));
  const maxPages = Math.min(60, Math.max(1, options?.maxPages ?? 30));
  const rangeStart = isoDaysAgo(days);
  const out: DelhiveryOneListedShipment[] = [];
  const seen = new Set<string>();

  // READY_TO_SHIP / READY_FOR_PICKUP often do NOT appear in shipment-search.
  // Pull them from sale-orders (+ AWB detail) first so Hub sync never times out
  // before importing the newest pending pickups.
  try {
    const earlyRows = await listDelhiveryOneEarlySaleOrders({
      pageSize: Math.min(50, pageSize),
      maxPages: 4,
    });
    for (const row of earlyRows) {
      if (!row.awb || seen.has(row.awb)) continue;
      seen.add(row.awb);
      out.push(row);
    }
  } catch {
    // Continue with shipment-search.
  }

  // Use created_at / updated_at for the date window. Do NOT require a recent
  // manifested_at — READY_TO_SHIP and pre-pickup rows often have null/0 manifest time.
  const searchArgsBase = {
    search_on: ["wbn"],
    search_term: "",
    search_type: "CONTAINS",
    page_size: pageSize,
    direction: "DESC",
    op: "GTE",
    value: rangeStart,
    range_updated_at_op: "GTE",
    range_updated_at_value: rangeStart,
    range_manifested_at_op: "GTE",
    range_manifested_at_value: EPOCH_IST,
    range_estimated_delivery_date_op: "GTE",
    range_estimated_delivery_date_value: EPOCH_IST,
    range_shipped_at_op: "GTE",
    range_shipped_at_value: EPOCH_IST,
    range_dispatch_count_op: "GTE",
    range_dispatch_count_value: 0,
    filter_shipment_type: ["FORWARD"],
    filter_only_master_wbn: true,
  } as const;

  for (const sortField of ["created_at", "updated_at", "manifested_at"] as const) {
    for (let page = 1; page <= maxPages; page += 1) {
      const payload = await callD1McpTool(config, "shipment-search", {
        ...searchArgsBase,
        page,
        field: sortField,
      });
      const batch = extractSearchResults(payload)
        .map((row) => asRecord(row))
        .filter((row): row is Record<string, unknown> => Boolean(row))
        .map(mapListedShipment)
        .filter((row): row is DelhiveryOneListedShipment => Boolean(row));
      let added = 0;
      for (const row of batch) {
        if (seen.has(row.awb)) continue;
        seen.add(row.awb);
        out.push(row);
        added += 1;
      }
      if (batch.length < pageSize) break;
      // Stop paging a sort when it stops contributing new AWBs and page is deep.
      if (added === 0 && page > 3) break;
    }
  }

  // Broader sale-order sweep for any early rows the status filter missed.
  try {
    const orderRows = await listDelhiveryOneSaleOrders({
      days,
      pageSize,
      maxPages: Math.min(8, maxPages),
    });
    for (const row of orderRows) {
      if (!row.awb || seen.has(row.awb)) continue;
      seen.add(row.awb);
      out.push(row);
    }
  } catch {
    // Shipment search results are still usable if sale-order listing fails.
  }

  return out;
}

export async function searchDelhiveryOneShipment(query: string): Promise<DelhiveryOneTrackResult | null> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return null;
  const q = query.trim();
  if (!q) return null;
  const rangeStart = "2000-01-01T00:00:00+05:30";
  const payload = await callD1McpTool(config, "shipment-search", {
    search_on: ["oid", "wbn"],
    search_term: q,
    search_type: "CONTAINS",
    page_size: 10,
    page: 1,
    field: "manifested_at",
    direction: "DESC",
    op: "GTE",
    value: rangeStart,
    range_updated_at_op: "GTE",
    range_updated_at_value: rangeStart,
    range_manifested_at_op: "GTE",
    range_manifested_at_value: rangeStart,
    range_estimated_delivery_date_op: "GTE",
    range_estimated_delivery_date_value: rangeStart,
    range_shipped_at_op: "GTE",
    range_shipped_at_value: rangeStart,
    range_dispatch_count_op: "GTE",
    range_dispatch_count_value: 0,
    filter_order_id: [q],
  });
  const rows = extractSearchResults(payload);
  const match =
    rows
      .map((row) => asRecord(row))
      .find((row) => {
        if (!row) return false;
        const order = asString(row.order_number);
        const awb = asString(row.awb_number);
        return order === q || awb === q || order.includes(q) || awb.includes(q);
      }) || asRecord(rows[0]);
  if (!match) return null;
  const awb = asString(match.awb_number);
  const originAddr = asRecord(match.origin_address);
  const shippingAddr = asRecord(match.shipping_address);
  const origin =
    cityFromAddress(originAddr) ||
    asString(match.pickup_location_name) ||
    asString(originAddr?.city);
  const destination =
    asString(match.destination) ||
    cityFromAddress(shippingAddr) ||
    [asString(shippingAddr?.first_name), asString(shippingAddr?.city)].filter(Boolean).join(", ");
  const status =
    asString(match.unmapped_shipment_status) ||
    asString(match.shipment_status) ||
    asString(match.last_update);
  if (!awb && !status) return null;
  return {
    awb,
    status,
    origin: origin || null,
    destination: destination || null,
    orderNumber: asString(match.order_number) || q,
    scans: status
      ? [
          {
            status,
            location: destination || origin || null,
            at: match.manifest_at != null ? String(match.manifest_at) : null,
            instructions: asString(match.last_update) || asString(match.remarks) || null,
          },
        ]
      : [],
  };
}

export async function trackDelhiveryOneAwb(awb: string): Promise<DelhiveryOneTrackResult | null> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return null;
  const waybill = awb.trim();
  if (!waybill) return null;

  const [historyRaw, detailsRaw] = await Promise.allSettled([
    callD1McpTool(config, "get-awb-transit-history", { awb_number: waybill }),
    callD1McpTool(config, "get-shipment-details-by-awb", { awb_number: waybill }),
  ]);

  const history = historyRaw.status === "fulfilled" ? asRecord(historyRaw.value) : null;
  const details = detailsRaw.status === "fulfilled" ? asRecord(detailsRaw.value) : null;
  if (!history && !details) return null;

  const transit = Array.isArray(history?.transit_history) ? history.transit_history : [];
  const scans: DelhiveryOneTrackScan[] = transit.map((row) => {
    const rec = asRecord(row) ?? {};
    const status = asString(rec.status) || asString(rec.remarks);
    return {
      status,
      location: locationFromStatus(status),
      at: asString(rec.transit_at_string) || (rec.transit_at != null ? String(rec.transit_at) : null),
      instructions: asString(rec.remarks) || null,
    };
  });

  const status =
    asString(history?.delivery_status) ||
    asString(details?.shipment_status) ||
    asString(details?.last_update) ||
    scans[scans.length - 1]?.status ||
    "";
  if (!status && scans.length === 0) return null;

  return {
    awb: asString(details?.awb_number) || waybill,
    status,
    origin: asString(details?.origin) || null,
    destination: asString(details?.destination) || null,
    orderNumber: asString(details?.order_number) || null,
    scans,
  };
}

/** Track a B2B / LTL shipment by LRN using the B2B hq client mapping. */
export async function trackDelhiveryB2bLrn(lrn: string): Promise<DelhiveryOneTrackResult | null> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return null;
  const id = lrn.trim();
  if (!id) return null;
  const hqClientId = await resolveDelhiveryHqClientId("b2b");
  const payload = await callD1McpTool(
    config,
    "lrn-shipment-search",
    {
      page_size: 10,
      page: 1,
      filter_lrn: [id],
    },
    hqClientId,
  );
  const rows = extractSearchResults(payload);
  const match =
    rows
      .map((row) => asRecord(row))
      .find((row) => {
        if (!row) return false;
        const rowLrn = asString(row.lrn);
        const mwn = asString(row.mwn);
        return rowLrn === id || mwn === id || rowLrn.includes(id);
      }) || asRecord(rows[0]);
  if (!match) return null;

  const originRec = asRecord(match.origin) || asRecord(match.pickup_details);
  const destRec = asRecord(match.destination);
  const dates = asRecord(match.dates);
  const status = asString(match.shipment_status) || asString(match.status_type) || "Unknown";
  const origin =
    [asString(originRec?.city), asString(originRec?.state)].filter(Boolean).join(", ") ||
    asString(originRec?.client_warehouse_name) ||
    null;
  const destination =
    [asString(destRec?.city), asString(destRec?.state)].filter(Boolean).join(", ") || null;
  const at =
    dates?.manifested_at != null
      ? String(dates.manifested_at)
      : dates?.created_at != null
        ? String(dates.created_at)
        : null;

  return {
    awb: asString(match.lrn) || asString(match.mwn) || id,
    status,
    origin,
    destination,
    orderNumber: asString(match.order_id) || null,
    scans: [
      {
        status,
        location: destination || origin,
        at,
        instructions: asString(match.payment_status) || asString(match.freight_mode) || null,
      },
    ],
  };
}

export type DelhiveryOneRate = {
  totalAmount: number;
  grossAmount: number | null;
  gstAmount: number | null;
  chargedWeightGm: number | null;
};

/**
 * Freight for one B2C shipment via Delhivery One's `bulk-rate-calculator`.
 * With an AWB, Delhivery rates the shipment's actual charged weight and zone.
 * Values must be upper-case (SURFACE/EXPRESS, PREPAID/COD, FORWARD) and L/B/H are required.
 */
export async function rateDelhiveryOneShipment(input: {
  awb?: string | null;
  originPin: string;
  destinationPin: string;
  weightKg: number;
  express?: boolean;
  codAmount?: number | null;
  lengthCm?: number | null;
  breadthCm?: number | null;
  heightCm?: number | null;
}): Promise<DelhiveryOneRate | null> {
  const config = getDelhiveryOneMcpConfig();
  if (!config) return null;
  const mode = input.express ? "EXPRESS" : "SURFACE";
  const cod = input.codAmount != null && input.codAmount > 0;
  const dim = (value: number | null | undefined) => (value != null && value > 0 ? value : 10);
  const awb = (input.awb || "").trim();
  const useAwb = Boolean(awb && !awb.startsWith("ORD-"));
  let payload: unknown;
  try {
    payload = await callD1McpTool(config, "bulk-rate-calculator", {
      id: `${mode}_${awb || Date.now()}`,
      origin_pin: input.originPin.trim(),
      destination_pin: input.destinationPin.trim(),
      shipping_mode: mode,
      shipment_type: "FORWARD",
      weight: Math.max(1, Math.round(input.weightKg * 1000)),
      weight_unit: "GM",
      payment_mode: cod ? "COD" : "PREPAID",
      cod_amount: cod ? input.codAmount : 0,
      length: dim(input.lengthCm),
      breadth: dim(input.breadthCm),
      height: dim(input.heightCm),
      packaging_type: "BOX",
      ...(useAwb ? { awb_number: awb } : {}),
    });
  } catch (error) {
    // Unknown / voided AWB: rate on pincodes and weight instead.
    if (useAwb && /not found/i.test(error instanceof Error ? error.message : "")) {
      return rateDelhiveryOneShipment({ ...input, awb: null });
    }
    throw error;
  }
  const rec = asRecord(payload);
  if (rec?.error_code) {
    if (useAwb && /not found/i.test(asString(rec.message))) {
      return rateDelhiveryOneShipment({ ...input, awb: null });
    }
    throw new Error(`Delhivery One rate: ${asString(rec.message) || asString(rec.error_code)}`);
  }
  const first = asRecord(Array.isArray(rec?.responses) ? rec!.responses[0] : null);
  if (!first) return null;
  if (first.success === false) {
    throw new Error(`Delhivery One rate: ${asString(first.message) || "no rate"}`);
  }
  const total = Number(first.total_amount);
  if (!Number.isFinite(total) || total <= 0) return null;
  const gross = Number(first.gross_amount);
  const tax = asRecord(first.tax_data) || {};
  const gst = ["cgst", "sgst", "igst"].reduce((sum, key) => sum + (Number(tax[key]) || 0), 0);
  const charged = Number(first.charged_weight);
  return {
    totalAmount: Math.round(total * 100) / 100,
    grossAmount: Number.isFinite(gross) ? gross : null,
    gstAmount: gst > 0 ? Math.round(gst * 100) / 100 : null,
    chargedWeightGm: Number.isFinite(charged) ? charged : null,
  };
}
