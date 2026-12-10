/**
 * Meta (Facebook / Instagram) Lead Ads → XGoo enquiries.
 *
 * Leads from XGoo's Meta ad campaigns arrive two ways:
 *  1. Real time: Meta calls POST /api/meta/leads/webhook with a `leadgen` change
 *     (object "page"); we fetch the lead from the Graph API and create an enquiry.
 *  2. Catch-up: "Sync leads now" in XGoo Command pulls recent leads from every
 *     lead form on the Page (also covers leads missed while the server was down).
 *
 * Every lead becomes a booking_requests row with source "meta_ads". It is routed
 * to the XGoo Hub serving the lead's pincode; otherwise to the configured default
 * Hub; otherwise it stays unassigned and only XGoo Command sees it.
 *
 * Settings and the de-duplication log live in their own tables (created at runtime,
 * see docs/migrations/2026-12-10-meta-leads.sql) so the offices table is untouched.
 */
import crypto from "crypto";
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION?.trim() || "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const LEAD_FIELDS =
  "id,created_time,field_data,form_id,ad_id,ad_name,adset_name,campaign_name,platform,is_organic";

export type MetaLeadsSettings = {
  enabled: boolean;
  pageId: string;
  pageName?: string;
  pageAccessToken: string;
  verifyToken: string;
  /** Hub (branch) for leads whose pincode doesn't match any Hub. Empty = Command only. */
  defaultBranchId?: string | null;
  lastSyncAt?: string | null;
  lastSyncSummary?: string | null;
  lastWebhookAt?: string | null;
  lastError?: string | null;
  /** Google Sheet lead tracker (interim until the Meta Page is connected). */
  sheetUrl?: string | null;
  sheetEnabled?: boolean;
  sheetLastSyncAt?: string | null;
  sheetLastSummary?: string | null;
  sheetLastError?: string | null;
};

export type MetaLeadsSettingsView = Omit<MetaLeadsSettings, "pageAccessToken"> & {
  hasPageAccessToken: boolean;
  pageAccessTokenHint: string;
  webhookPath: string;
  importedCount: number;
  sheetImportedCount: number;
};

type GraphLead = {
  id: string;
  created_time?: string;
  field_data?: Array<{ name?: string; values?: string[] }>;
  form_id?: string;
  ad_id?: string;
  ad_name?: string;
  adset_name?: string;
  campaign_name?: string;
  platform?: string;
  is_organic?: boolean;
};

export type MetaLeadImportResult =
  | { status: "created"; bookingRequestId: string; requestNumber: string }
  | { status: "duplicate"; bookingRequestId: string | null }
  | { status: "skipped"; reason: string };

let tablesReady: Promise<void> | null = null;

export function ensureMetaLeadTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS meta_lead_settings (
          office_id varchar PRIMARY KEY REFERENCES offices(id) ON DELETE CASCADE,
          settings jsonb NOT NULL DEFAULT '{}'::jsonb,
          updated_at timestamp DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS meta_lead_imports (
          leadgen_id varchar(64) PRIMARY KEY,
          office_id varchar NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
          booking_request_id varchar,
          form_id varchar(64),
          page_id varchar(64),
          campaign_name text,
          ad_name text,
          lead_created_at timestamp,
          imported_at timestamp DEFAULT now()
        )
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS idx_meta_lead_imports_office ON meta_lead_imports(office_id)`,
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS lead_sheet_imports (
          row_key varchar(200) PRIMARY KEY,
          office_id varchar NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
          booking_request_id varchar,
          sheet_status varchar(60),
          sheet_fingerprint varchar(64),
          imported_at timestamp DEFAULT now(),
          updated_at timestamp DEFAULT now()
        )
      `);
    })().catch((error) => {
      tablesReady = null;
      throw error;
    });
  }
  return tablesReady;
}

export function rows<T>(result: unknown): T[] {
  const r = result as { rows?: T[] } | T[];
  return Array.isArray(r) ? r : r.rows || [];
}

function normalizeSettings(raw: unknown): MetaLeadsSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<MetaLeadsSettings>;
  return {
    enabled: s.enabled !== false && Boolean(s.pageId && s.pageAccessToken),
    pageId: String(s.pageId || "").trim(),
    pageName: s.pageName ? String(s.pageName) : undefined,
    pageAccessToken: String(s.pageAccessToken || "").trim(),
    verifyToken: String(s.verifyToken || "").trim(),
    defaultBranchId: s.defaultBranchId || null,
    lastSyncAt: s.lastSyncAt || null,
    lastSyncSummary: s.lastSyncSummary || null,
    lastWebhookAt: s.lastWebhookAt || null,
    lastError: s.lastError || null,
    sheetUrl: s.sheetUrl || null,
    sheetEnabled: s.sheetEnabled === true && Boolean(s.sheetUrl),
    sheetLastSyncAt: s.sheetLastSyncAt || null,
    sheetLastSummary: s.sheetLastSummary || null,
    sheetLastError: s.sheetLastError || null,
  };
}

export async function getMetaLeadsSettings(officeId: string): Promise<MetaLeadsSettings> {
  await ensureMetaLeadTables();
  const result = await db.execute(
    sql`SELECT settings FROM meta_lead_settings WHERE office_id = ${officeId}`,
  );
  const row = rows<{ settings: unknown }>(result)[0];
  const settings = normalizeSettings(row?.settings);
  if (!settings.verifyToken) {
    settings.verifyToken = `xgoo-leads-${crypto.randomBytes(9).toString("hex")}`;
    await saveRawSettings(officeId, settings);
  }
  return settings;
}

async function saveRawSettings(officeId: string, settings: MetaLeadsSettings): Promise<void> {
  await ensureMetaLeadTables();
  const json = JSON.stringify(settings);
  await db.execute(sql`
    INSERT INTO meta_lead_settings (office_id, settings, updated_at)
    VALUES (${officeId}, ${json}::jsonb, now())
    ON CONFLICT (office_id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()
  `);
}

export async function patchSettings(officeId: string, patch: Partial<MetaLeadsSettings>): Promise<MetaLeadsSettings> {
  const current = await getMetaLeadsSettings(officeId);
  const next = normalizeSettings({ ...current, ...patch });
  if (patch.enabled === false) next.enabled = false;
  await saveRawSettings(officeId, next);
  return next;
}

async function countSheetImports(officeId: string): Promise<number> {
  const result = await db.execute(
    sql`SELECT count(*)::int AS n FROM lead_sheet_imports WHERE office_id = ${officeId} AND booking_request_id IS NOT NULL`,
  );
  return Number(rows<{ n: number }>(result)[0]?.n || 0);
}

export async function getMetaLeadsSettingsView(officeId: string): Promise<MetaLeadsSettingsView> {
  const settings = await getMetaLeadsSettings(officeId);
  const countResult = await db.execute(
    sql`SELECT count(*)::int AS n FROM meta_lead_imports WHERE office_id = ${officeId} AND booking_request_id IS NOT NULL`,
  );
  const { pageAccessToken, ...rest } = settings;
  return {
    ...rest,
    hasPageAccessToken: Boolean(pageAccessToken),
    pageAccessTokenHint: pageAccessToken ? `••••${pageAccessToken.slice(-6)}` : "",
    webhookPath: "/api/meta/leads/webhook",
    importedCount: Number(rows<{ n: number }>(countResult)[0]?.n || 0),
    sheetImportedCount: await countSheetImports(officeId),
  };
}

async function graph<T>(
  path: string,
  token: string,
  init?: { method?: "GET" | "POST" | "DELETE"; form?: Record<string, string> },
): Promise<T> {
  const url = `${GRAPH_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const method = init?.method || "GET";
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init?.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(init?.form ? { body: new URLSearchParams(init.form).toString() } : {}),
  });
  const text = await res.text();
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Meta returned an invalid response (HTTP ${res.status})`);
  }
  if (!res.ok || parsed?.error) {
    const err = parsed?.error || {};
    const hint =
      err.code === 190
        ? " The Page access token is invalid or expired — generate a new long-lived Page token."
        : err.code === 200 || err.code === 10
          ? " The token is missing the leads_retrieval / pages_manage_metadata permission, or the app isn't allowed to read this Page's leads (Leads Access Manager)."
          : "";
    throw new Error(`${err.message || `Meta request failed (HTTP ${res.status})`}${hint}`);
  }
  return parsed as T;
}

/** Saves Page ID / token, checks the token against Meta and subscribes the Page to leadgen. */
export async function connectMetaLeadsPage(
  officeId: string,
  input: {
    pageId?: string;
    pageAccessToken?: string;
    defaultBranchId?: string | null;
    enabled?: boolean;
  },
): Promise<{ settings: MetaLeadsSettingsView; subscribed: boolean; forms: number }> {
  const current = await getMetaLeadsSettings(officeId);
  const pageId = (input.pageId ?? current.pageId).trim();
  const token = (input.pageAccessToken?.trim() || current.pageAccessToken).trim();
  if (!pageId || !token) {
    throw new Error("Enter the Facebook Page ID and a Page access token.");
  }

  const page = await graph<{ id: string; name?: string }>(`/${encodeURIComponent(pageId)}?fields=id,name`, token);
  let subscribed = false;
  try {
    const sub = await graph<{ success?: boolean }>(`/${encodeURIComponent(page.id)}/subscribed_apps`, token, {
      method: "POST",
      form: { subscribed_fields: "leadgen" },
    });
    subscribed = sub.success === true;
  } catch (error) {
    await patchSettings(officeId, {
      pageId: page.id,
      pageName: page.name,
      pageAccessToken: token,
      lastError: `Page saved, but subscribing it to lead webhooks failed: ${(error as Error).message}`,
    });
    throw new Error(
      `Page found (${page.name || page.id}) but subscribing it to lead webhooks failed: ${(error as Error).message}`,
    );
  }

  let forms = 0;
  try {
    const list = await graph<{ data?: unknown[] }>(
      `/${encodeURIComponent(page.id)}/leadgen_forms?fields=id&limit=100`,
      token,
    );
    forms = list.data?.length || 0;
  } catch {
    // Listing forms is informative only.
  }

  await patchSettings(officeId, {
    pageId: page.id,
    pageName: page.name,
    pageAccessToken: token,
    enabled: input.enabled ?? true,
    ...(input.defaultBranchId !== undefined ? { defaultBranchId: input.defaultBranchId || null } : {}),
    lastError: null,
  });
  return { settings: await getMetaLeadsSettingsView(officeId), subscribed, forms };
}

export async function updateMetaLeadsPreferences(
  officeId: string,
  input: { enabled?: boolean; defaultBranchId?: string | null; regenerateVerifyToken?: boolean },
): Promise<MetaLeadsSettingsView> {
  await patchSettings(officeId, {
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    ...(input.defaultBranchId !== undefined ? { defaultBranchId: input.defaultBranchId || null } : {}),
    ...(input.regenerateVerifyToken
      ? { verifyToken: `xgoo-leads-${crypto.randomBytes(9).toString("hex")}` }
      : {}),
  });
  return getMetaLeadsSettingsView(officeId);
}

export async function disconnectMetaLeads(officeId: string): Promise<MetaLeadsSettingsView> {
  const current = await getMetaLeadsSettings(officeId);
  await saveRawSettings(officeId, {
    ...current,
    enabled: false,
    pageAccessToken: "",
    lastError: null,
  });
  return getMetaLeadsSettingsView(officeId);
}

/* ------------------------------------------------------------------ */
/* Lead → enquiry mapping                                              */
/* ------------------------------------------------------------------ */

function keyOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function humanize(name: string): string {
  const k = keyOf(name).replace(/_/g, " ").trim();
  return k ? k.charAt(0).toUpperCase() + k.slice(1) : name;
}

export type MappedLead = {
  name: string;
  phone: string;
  email: string | null;
  address: string;
  city: string | null;
  state: string | null;
  pincode: string | null;
  receiverCity: string | null;
  receiverPincode: string | null;
  destinationCountry: string | null;
  weightKg: string | null;
  answers: Array<{ label: string; value: string }>;
};

const NAME_KEYS = ["full_name", "name", "your_name", "customer_name"];
const PHONE_KEYS = ["phone_number", "phone", "mobile", "mobile_number", "whatsapp_number", "whatsapp", "contact_number"];
const EMAIL_KEYS = ["email", "email_address", "work_email"];
const CITY_KEYS = ["city", "pickup_city", "from_city", "your_city"];
const STATE_KEYS = ["state", "province", "region"];
const PIN_KEYS = ["zip_code", "post_code", "postal_code", "zip", "pincode", "pin_code", "pickup_pincode", "from_pincode"];
const ADDRESS_KEYS = ["street_address", "address", "pickup_address", "full_address"];

function looksLike(key: string, hints: string[]): boolean {
  return hints.some((h) => key.includes(h));
}

export function mapLeadFields(fieldData: GraphLead["field_data"]): MappedLead {
  const answers: Array<{ label: string; value: string }> = [];
  const byKey = new Map<string, string>();
  for (const field of fieldData || []) {
    const name = String(field.name || "").trim();
    const value = (field.values || []).map((v) => String(v).trim()).filter(Boolean).join(", ");
    if (!name || !value) continue;
    byKey.set(keyOf(name), value);
    answers.push({ label: humanize(name), value });
  }
  const pick = (keys: string[]) => {
    for (const k of keys) {
      const v = byKey.get(k);
      if (v) return v;
    }
    return null;
  };
  const pickWhere = (test: (key: string) => boolean) => {
    for (const [k, v] of Array.from(byKey.entries())) if (test(k)) return v;
    return null;
  };

  const first = byKey.get("first_name");
  const last = byKey.get("last_name");
  const name = pick(NAME_KEYS) || [first, last].filter(Boolean).join(" ") || "Meta lead";
  const phone = (pick(PHONE_KEYS) || pickWhere((k) => looksLike(k, ["phone", "mobile", "whatsapp"])) || "")
    .replace(/[^\d+]/g, "")
    .slice(0, 20);
  const email = pick(EMAIL_KEYS) || pickWhere((k) => k.includes("email"));

  const isDestination = (k: string) => looksLike(k, ["destination", "deliver", "to_city", "to_pincode", "receiver", "drop", "send_to", "send_your", "ship_to", "where"]);
  const receiverCity = pickWhere((k) => isDestination(k) && !looksLike(k, ["pin", "zip", "post", "country"]));
  const receiverPinRaw = pickWhere((k) => isDestination(k) && looksLike(k, ["pin", "zip", "post"]));
  const destinationCountry = pickWhere((k) => k.includes("country") && (isDestination(k) || k.includes("destination")))
    || pickWhere((k) => k === "country" || k === "destination_country");
  const pinRaw = pick(PIN_KEYS);
  const weightRaw = pickWhere((k) => k.includes("weight"));
  const weightNum = weightRaw ? parseFloat(weightRaw.replace(/[^\d.]/g, "")) : NaN;

  return {
    name: name.slice(0, 255),
    phone,
    email: email ? email.slice(0, 255) : null,
    address: pick(ADDRESS_KEYS) || "",
    city: pick(CITY_KEYS),
    state: pick(STATE_KEYS),
    pincode: pinRaw ? pinRaw.replace(/\D/g, "").slice(0, 6) || null : null,
    receiverCity,
    receiverPincode: receiverPinRaw ? receiverPinRaw.replace(/\D/g, "").slice(0, 6) || null : null,
    destinationCountry,
    weightKg: Number.isFinite(weightNum) && weightNum > 0 ? weightNum.toFixed(2) : null,
    answers,
  };
}

function leadNotes(lead: GraphLead, mapped: MappedLead): string {
  const meta = [
    lead.campaign_name && `Campaign: ${lead.campaign_name}`,
    lead.adset_name && `Ad set: ${lead.adset_name}`,
    lead.ad_name && `Ad: ${lead.ad_name}`,
    lead.platform && `Platform: ${lead.platform === "ig" ? "Instagram" : lead.platform === "fb" ? "Facebook" : lead.platform}`,
    lead.is_organic ? "Organic lead" : null,
    `Meta lead ID: ${lead.id}`,
  ].filter(Boolean);
  const qa = mapped.answers.map((a) => `${a.label}: ${a.value}`);
  return [`Lead from Meta Ads`, ...meta, "", "Form answers:", ...qa].join("\n").slice(0, 4000);
}

const INDIA = /^(india|in|bharat)$/i;

export async function importMetaLead(
  officeId: string,
  lead: GraphLead,
  context: { pageId?: string; defaultBranchId?: string | null },
): Promise<MetaLeadImportResult> {
  await ensureMetaLeadTables();
  if (!lead?.id) return { status: "skipped", reason: "Lead has no ID" };

  // Claim the lead first so concurrent webhook + sync runs can't double-import.
  const claim = await db.execute(sql`
    INSERT INTO meta_lead_imports (leadgen_id, office_id, form_id, page_id, campaign_name, ad_name, lead_created_at)
    VALUES (
      ${lead.id}, ${officeId}, ${lead.form_id || null}, ${context.pageId || null},
      ${lead.campaign_name || null}, ${lead.ad_name || null},
      ${lead.created_time ? new Date(lead.created_time).toISOString() : null}
    )
    ON CONFLICT (leadgen_id) DO NOTHING
    RETURNING leadgen_id
  `);
  if (!rows(claim).length) {
    const existing = await db.execute(
      sql`SELECT booking_request_id FROM meta_lead_imports WHERE leadgen_id = ${lead.id}`,
    );
    return {
      status: "duplicate",
      bookingRequestId: rows<{ booking_request_id: string | null }>(existing)[0]?.booking_request_id || null,
    };
  }

  try {
    const mapped = mapLeadFields(lead.field_data);
    let branchId: string | null = null;
    if (mapped.pincode && mapped.pincode.length === 6) {
      const branch = await storage.findBranchForPickup(officeId, { pincode: mapped.pincode });
      branchId = branch?.id || null;
    }
    if (!branchId && context.defaultBranchId) branchId = context.defaultBranchId;

    const international = Boolean(mapped.destinationCountry && !INDIA.test(mapped.destinationCountry.trim()));
    const addressParts = [mapped.address, mapped.city, mapped.state, mapped.pincode].filter(Boolean);
    const request = await storage.createBookingRequest({
      officeId,
      branchId,
      senderName: mapped.name,
      senderPhone: mapped.phone || "-",
      senderEmail: mapped.email,
      senderAddress: addressParts.join(", "),
      senderCity: mapped.city,
      senderState: mapped.state,
      senderPincode: mapped.pincode,
      receiverName: "To be confirmed",
      receiverPhone: "",
      receiverAddress: "",
      receiverCity: mapped.receiverCity,
      receiverPincode: mapped.receiverPincode,
      weight: mapped.weightKg,
      shipmentType: international ? "international" : "domestic",
      destinationCountry: international ? mapped.destinationCountry : null,
      source: "meta_ads",
      status: "pending",
      notes: leadNotes(lead, mapped),
      ...(lead.created_time ? { createdAt: new Date(lead.created_time) } : {}),
    } as any);

    await db.execute(sql`
      UPDATE meta_lead_imports SET booking_request_id = ${request.id} WHERE leadgen_id = ${lead.id}
    `);
    return { status: "created", bookingRequestId: request.id, requestNumber: request.requestNumber };
  } catch (error) {
    // Release the claim so a later sync can retry.
    await db.execute(sql`DELETE FROM meta_lead_imports WHERE leadgen_id = ${lead.id} AND booking_request_id IS NULL`);
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Catch-up sync                                                       */
/* ------------------------------------------------------------------ */

export async function syncMetaLeads(
  officeId: string,
  options?: { sinceDays?: number },
): Promise<{ forms: number; fetched: number; created: number; duplicates: number; failed: number; summary: string }> {
  const settings = await getMetaLeadsSettings(officeId);
  if (!settings.pageId || !settings.pageAccessToken) {
    throw new Error("Connect a Facebook Page first.");
  }
  const sinceDays = Math.min(Math.max(options?.sinceDays ?? 30, 1), 90);
  const since = Math.floor(Date.now() / 1000) - sinceDays * 86400;

  let forms = 0;
  let fetched = 0;
  let created = 0;
  let duplicates = 0;
  let failed = 0;
  try {
    let formsPath: string | null =
      `/${encodeURIComponent(settings.pageId)}/leadgen_forms?fields=id,name,status&limit=100`;
    const formIds: string[] = [];
    while (formsPath && formIds.length < 500) {
      const page: { data?: Array<{ id: string }>; paging?: { next?: string } } = await graph(formsPath, settings.pageAccessToken);
      formIds.push(...(page.data || []).map((f) => f.id));
      formsPath = page.paging?.next ? page.paging.next.replace(GRAPH_BASE, "") : null;
    }
    forms = formIds.length;

    const filtering = encodeURIComponent(
      JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: since }]),
    );
    for (const formId of formIds) {
      let leadsPath: string | null =
        `/${encodeURIComponent(formId)}/leads?fields=${LEAD_FIELDS}&limit=100&filtering=${filtering}`;
      let pages = 0;
      while (leadsPath && pages < 20) {
        pages += 1;
        const page: { data?: GraphLead[]; paging?: { next?: string } } = await graph(leadsPath, settings.pageAccessToken);
        for (const lead of page.data || []) {
          fetched += 1;
          try {
            const result = await importMetaLead(officeId, { ...lead, form_id: lead.form_id || formId }, {
              pageId: settings.pageId,
              defaultBranchId: settings.defaultBranchId,
            });
            if (result.status === "created") created += 1;
            else if (result.status === "duplicate") duplicates += 1;
          } catch (error) {
            failed += 1;
            console.warn("[meta-leads] import failed", lead.id, (error as Error).message);
          }
        }
        leadsPath = page.paging?.next ? page.paging.next.replace(GRAPH_BASE, "") : null;
      }
    }
  } catch (error) {
    await patchSettings(officeId, { lastError: (error as Error).message });
    throw error;
  }

  const summary = `${created} new enquir${created === 1 ? "y" : "ies"} from ${fetched} lead(s) in ${forms} form(s), last ${sinceDays} days${duplicates ? ` · ${duplicates} already imported` : ""}${failed ? ` · ${failed} failed` : ""}`;
  await patchSettings(officeId, {
    lastSyncAt: new Date().toISOString(),
    lastSyncSummary: summary,
    lastError: failed ? `${failed} lead(s) could not be imported — see server log` : null,
  });
  return { forms, fetched, created, duplicates, failed, summary };
}

/* ------------------------------------------------------------------ */
/* Webhook                                                             */
/* ------------------------------------------------------------------ */

async function findOfficeForPage(pageId: string): Promise<{ officeId: string; settings: MetaLeadsSettings } | null> {
  await ensureMetaLeadTables();
  const result = await db.execute(
    sql`SELECT office_id, settings FROM meta_lead_settings WHERE settings->>'pageId' = ${pageId} LIMIT 1`,
  );
  const row = rows<{ office_id: string; settings: unknown }>(result)[0];
  if (!row) return null;
  return { officeId: row.office_id, settings: normalizeSettings(row.settings) };
}

async function verifyTokenMatches(token: string): Promise<boolean> {
  const envToken = process.env.META_LEADS_VERIFY_TOKEN?.trim();
  if (envToken && token === envToken) return true;
  await ensureMetaLeadTables();
  const result = await db.execute(
    sql`SELECT 1 FROM meta_lead_settings WHERE settings->>'verifyToken' = ${token} LIMIT 1`,
  );
  return rows(result).length > 0;
}

export async function handleMetaLeadsWebhookGet(req: Request, res: Response): Promise<void> {
  const mode = req.query["hub.mode"];
  const token = String(req.query["hub.verify_token"] || "");
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token && (await verifyTokenMatches(token))) {
    res.status(200).send(String(challenge ?? ""));
    return;
  }
  res.sendStatus(403);
}

function signatureValid(req: Request): boolean {
  const secret = process.env.META_APP_SECRET?.trim();
  if (!secret) return true;
  const header = String(req.headers["x-hub-signature-256"] || "");
  const raw = (req as unknown as { rawBody?: Buffer }).rawBody;
  if (!header.startsWith("sha256=") || !raw) return false;
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const given = header.slice(7);
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

type LeadgenWebhookBody = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: { leadgen_id?: string; page_id?: string; form_id?: string; ad_id?: string; created_time?: number };
    }>;
  }>;
};

/** Processes a `page` webhook body. Safe to call from another webhook route. */
export async function processMetaLeadsWebhookBody(body: LeadgenWebhookBody): Promise<void> {
  if (body?.object !== "page") return;
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "leadgen") continue;
      const leadgenId = change.value?.leadgen_id;
      const pageId = change.value?.page_id || entry.id;
      if (!leadgenId || !pageId) continue;
      const target = await findOfficeForPage(String(pageId));
      if (!target) {
        console.warn("[meta-leads] webhook for unknown page", pageId);
        continue;
      }
      if (!target.settings.enabled || !target.settings.pageAccessToken) continue;
      try {
        const lead = await graph<GraphLead>(
          `/${encodeURIComponent(String(leadgenId))}?fields=${LEAD_FIELDS}`,
          target.settings.pageAccessToken,
        );
        const result = await importMetaLead(target.officeId, lead, {
          pageId: String(pageId),
          defaultBranchId: target.settings.defaultBranchId,
        });
        await patchSettings(target.officeId, {
          lastWebhookAt: new Date().toISOString(),
          ...(result.status === "created" ? { lastError: null } : {}),
        });
        if (result.status === "created") {
          console.log(`[meta-leads] lead ${leadgenId} → enquiry ${result.requestNumber}`);
        }
      } catch (error) {
        console.warn("[meta-leads] webhook lead import failed", leadgenId, (error as Error).message);
        await patchSettings(target.officeId, {
          lastWebhookAt: new Date().toISOString(),
          lastError: `Lead ${leadgenId}: ${(error as Error).message}`,
        }).catch(() => undefined);
      }
    }
  }
}

export async function handleMetaLeadsWebhookPost(req: Request, res: Response): Promise<void> {
  res.sendStatus(200);
  if (!signatureValid(req)) {
    console.warn("[meta-leads] webhook signature mismatch — ignored");
    return;
  }
  try {
    await processMetaLeadsWebhookBody(req.body as LeadgenWebhookBody);
  } catch (error) {
    console.error("[meta-leads] webhook processing failed", error);
  }
}
