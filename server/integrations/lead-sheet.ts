/**
 * Google Sheet lead tracker → XGoo enquiries (interim feed until Meta is connected directly).
 *
 * The sheet must be shared as "Anyone with the link can view". Every minute we
 * download it as CSV, find the header row (the one with a name and a phone/WhatsApp
 * column), and:
 *  - create an enquiry (source "meta_ads") for each new lead row, and
 *  - when a row's Lead Status / Client Notes / other cells change, refresh that
 *    enquiry's notes and move its status (unless XGoo staff already approved/converted it).
 *
 * Every column is copied into the enquiry notes, so new sheet columns show up without code changes.
 */
import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { bookingRequests } from "@shared/schema";
import { storage } from "../storage";
import { ensureMetaLeadTables, getMetaLeadsSettings, patchSettings, rows } from "./meta-leads";

const POLL_MS = 60 * 1000;

export function parseSheetUrl(url: string): { id: string; gid: string | null } | null {
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(url || "");
  if (!m) return null;
  const gid = /[?#&]gid=(\d+)/.exec(url)?.[1] || null;
  return { id: m[1], gid };
}

export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type Columns = {
  name: number;
  phone: number;
  email: number;
  platform: number;
  describes: number;
  service: number;
  from: number;
  to: number;
  weight: number;
  status: number;
  notes: number;
  date: number;
};

function findColumns(header: string[]): Columns {
  const h = header.map(norm);
  const find = (...tests: Array<(x: string) => boolean>) => {
    for (const t of tests) {
      const i = h.findIndex(t);
      if (i >= 0) return i;
    }
    return -1;
  };
  return {
    name: find((x) => x === "full name", (x) => x === "name", (x) => x.includes("name")),
    phone: find((x) => x.includes("whatsapp"), (x) => x.includes("phone"), (x) => x.includes("mobile")),
    email: find((x) => x.includes("email")),
    platform: find((x) => x === "platform", (x) => x.includes("platform")),
    describes: find((x) => x.includes("describes"), (x) => x.includes("customer type")),
    service: find((x) => x.includes("service")),
    from: find((x) => x.startsWith("from"), (x) => x.includes("pickup"), (x) => x.includes("origin")),
    to: find((x) => x.includes("destination"), (x) => x.startsWith("to ")),
    weight: find((x) => x.includes("weight")),
    status: find((x) => x === "lead status", (x) => x.includes("status")),
    notes: find((x) => x.includes("client notes"), (x) => x.includes("notes"), (x) => x.includes("remark")),
    date: find((x) => x.includes("created"), (x) => x === "date", (x) => x.includes("lead date")),
  };
}

function headerRowIndex(table: string[][]): number {
  return table.findIndex((r) => {
    const cells = r.map(norm);
    return cells.some((c) => c.includes("name")) && cells.some((c) => /whatsapp|phone|mobile/.test(c));
  });
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Sheets turns "2-10" into "02-Oct"; undo that so the weight range reads correctly. */
export function cleanWeight(raw: string): string {
  const v = raw.trim();
  const m = /^(\d{1,2})-([A-Za-z]{3})$/.exec(v);
  if (m && MONTHS[m[2].toLowerCase()]) return `${Number(m[1])}-${MONTHS[m[2].toLowerCase()]}`;
  return v;
}

function weightKg(raw: string): string | null {
  const v = cleanWeight(raw);
  if (/\d\s*-\s*\d/.test(v)) return null; // a range — kept in notes
  const n = parseFloat(v.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 && n < 100000 ? n.toFixed(2) : null;
}

function phoneOf(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`.slice(0, 20);
}

const INDIA_WORDS = /^(all\s*india|india|pan\s*india|anywhere in india)$/i;

function sheetStatusToEnquiry(status: string): "pending" | "reviewed" | "rejected" | null {
  const s = status.trim().toLowerCase();
  if (!s || s === "pending" || s === "new") return "pending";
  if (s.startsWith("qualified") || s.includes("interested") || s.includes("follow")) return "reviewed";
  if (s.startsWith("unqualified") || s.includes("invalid") || s.includes("not interested") || s.includes("junk")) {
    return "rejected";
  }
  return null;
}

function platformLabel(p: string) {
  const v = p.trim().toLowerCase();
  if (v === "ig") return "Instagram";
  if (v === "fb") return "Facebook";
  return p.trim();
}

type SheetLead = {
  key: string;
  fingerprint: string;
  status: string;
  createdAt: Date | null;
  data: {
    senderName: string;
    senderPhone: string;
    senderEmail: string | null;
    senderAddress: string;
    senderCity: string | null;
    receiverCity: string | null;
    destinationCountry: string | null;
    shipmentType: "domestic" | "international";
    weight: string | null;
    notes: string;
  };
};

export function sheetRowsToLeads(table: string[][]): SheetLead[] {
  const hi = headerRowIndex(table);
  if (hi < 0) throw new Error("Couldn't find the header row (needs a name column and a WhatsApp/phone column).");
  const header = table[hi].map((h) => h.trim());
  const col = findColumns(header);
  const at = (r: string[], i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");
  const seen = new Map<string, number>();
  const leads: SheetLead[] = [];

  for (const r of table.slice(hi + 1)) {
    const name = at(r, col.name);
    const phoneRaw = at(r, col.phone);
    if (!name && !phoneRaw) continue;
    const phone = phoneOf(phoneRaw);

    const baseKey = `sheet:${phone.replace(/\D/g, "") || "nophone"}:${name.toLowerCase().replace(/\s+/g, " ")}`.slice(0, 180);
    const n = (seen.get(baseKey) || 0) + 1;
    seen.set(baseKey, n);
    const key = n > 1 ? `${baseKey}#${n}` : baseKey;

    const from = at(r, col.from);
    const to = at(r, col.to);
    const service = at(r, col.service);
    const international =
      /international/i.test(service) || Boolean(to && !INDIA_WORDS.test(to) && /international/i.test(service));
    const status = at(r, col.status);

    const lines: string[] = ["Lead from Meta Ads (lead sheet)"];
    header.forEach((h, i) => {
      if (!h || i === col.name || i === col.phone) return;
      let v = at(r, i);
      if (i === col.weight && v) v = cleanWeight(v);
      if (i === col.platform && v) v = platformLabel(v);
      if (v) lines.push(`${h}: ${v}`);
    });

    const dateRaw = at(r, col.date);
    const parsedDate = dateRaw ? new Date(dateRaw) : null;

    leads.push({
      key,
      status,
      createdAt: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null,
      fingerprint: crypto.createHash("sha256").update(JSON.stringify(r)).digest("hex").slice(0, 32),
      data: {
        senderName: (name || "Sheet lead").slice(0, 255),
        senderPhone: phone || "-",
        senderEmail: at(r, col.email) || null,
        senderAddress: from,
        senderCity: from ? from.slice(0, 100) : null,
        receiverCity: !international && to ? to.slice(0, 100) : null,
        destinationCountry: international && to ? to.slice(0, 100) : null,
        shipmentType: international ? "international" : "domestic",
        weight: col.weight >= 0 ? weightKg(at(r, col.weight)) : null,
        notes: lines.join("\n").slice(0, 4000),
      },
    });
  }
  return leads;
}

async function fetchSheet(url: string): Promise<string[][]> {
  const parsed = parseSheetUrl(url);
  if (!parsed) throw new Error("That isn't a Google Sheets link.");
  const exportUrl = `https://docs.google.com/spreadsheets/d/${parsed.id}/export?format=csv${parsed.gid ? `&gid=${parsed.gid}` : ""}`;
  const res = await fetch(exportUrl, { redirect: "follow" });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("text/csv")) {
    throw new Error(
      `Couldn't read the sheet (HTTP ${res.status}). Share it as "Anyone with the link can view".`,
    );
  }
  return parseCsv(await res.text());
}

async function branchForLocation(officeId: string, location: string): Promise<string | null> {
  if (!location) return null;
  const loc = location.toLowerCase();
  const branches = (await storage.getBranchesByOffice(officeId)).filter((b) => b.isActive);
  const hit = branches.find((b) => {
    const city = (b.city || "").trim().toLowerCase();
    return city.length >= 3 && loc.includes(city);
  });
  return hit?.id || null;
}

export async function syncLeadSheet(officeId: string): Promise<{
  rows: number;
  created: number;
  updated: number;
  summary: string;
}> {
  await ensureMetaLeadTables();
  const settings = await getMetaLeadsSettings(officeId);
  if (!settings.sheetUrl) throw new Error("Add the lead sheet link first.");

  let created = 0;
  let updated = 0;
  let leads: SheetLead[] = [];
  try {
    leads = sheetRowsToLeads(await fetchSheet(settings.sheetUrl));
    const existing = await db.execute(
      sql`SELECT row_key, booking_request_id, sheet_status, sheet_fingerprint FROM lead_sheet_imports WHERE office_id = ${officeId}`,
    );
    const known = new Map(
      rows<{ row_key: string; booking_request_id: string | null; sheet_status: string | null; sheet_fingerprint: string | null }>(existing)
        .map((r) => [r.row_key, r]),
    );

    for (const lead of leads) {
      const prior = known.get(lead.key);
      if (!prior) {
        const claim = await db.execute(sql`
          INSERT INTO lead_sheet_imports (row_key, office_id, sheet_status, sheet_fingerprint)
          VALUES (${lead.key}, ${officeId}, ${lead.status}, ${lead.fingerprint})
          ON CONFLICT (row_key) DO NOTHING
          RETURNING row_key
        `);
        if (!rows(claim).length) continue;
        try {
          const branchId =
            (await branchForLocation(officeId, lead.data.senderCity || "")) || settings.defaultBranchId || null;
          const status = sheetStatusToEnquiry(lead.status) || "pending";
          const request = await storage.createBookingRequest({
            officeId,
            branchId,
            ...lead.data,
            receiverName: "To be confirmed",
            receiverPhone: "",
            receiverAddress: "",
            source: "meta_ads",
            status,
            ...(lead.createdAt ? { createdAt: lead.createdAt } : {}),
          } as any);
          await db.execute(
            sql`UPDATE lead_sheet_imports SET booking_request_id = ${request.id} WHERE row_key = ${lead.key}`,
          );
          created += 1;
        } catch (error) {
          await db.execute(sql`DELETE FROM lead_sheet_imports WHERE row_key = ${lead.key} AND booking_request_id IS NULL`);
          console.warn("[lead-sheet] import failed", (error as Error).message);
        }
        continue;
      }

      if (prior.sheet_fingerprint === lead.fingerprint || !prior.booking_request_id) continue;
      const current = await storage.getBookingRequest(prior.booking_request_id);
      if (current) {
        const patch: Record<string, unknown> = { notes: lead.data.notes };
        const nextStatus = sheetStatusToEnquiry(lead.status);
        const statusChanged = (prior.sheet_status || "") !== lead.status;
        if (
          statusChanged &&
          nextStatus &&
          ["pending", "reviewed", "rejected"].includes(current.status) &&
          current.status !== nextStatus
        ) {
          patch.status = nextStatus;
          patch.reviewedAt = new Date();
        }
        await db
          .update(bookingRequests)
          .set(patch)
          .where(and(eq(bookingRequests.id, current.id), eq(bookingRequests.officeId, officeId)));
        updated += 1;
      }
      await db.execute(sql`
        UPDATE lead_sheet_imports
        SET sheet_status = ${lead.status}, sheet_fingerprint = ${lead.fingerprint}, updated_at = now()
        WHERE row_key = ${lead.key}
      `);
    }
  } catch (error) {
    await patchSettings(officeId, {
      sheetLastSyncAt: new Date().toISOString(),
      sheetLastError: (error as Error).message,
    });
    throw error;
  }

  const summary = `${leads.length} lead(s) in sheet · ${created} new · ${updated} updated`;
  await patchSettings(officeId, {
    sheetLastSyncAt: new Date().toISOString(),
    sheetLastSummary: summary,
    sheetLastError: null,
  });
  return { rows: leads.length, created, updated, summary };
}

let pollTimer: ReturnType<typeof setInterval> | null = null;
let polling = false;

async function pollAll() {
  if (polling) return;
  polling = true;
  try {
    await ensureMetaLeadTables();
    const result = await db.execute(
      sql`SELECT office_id FROM meta_lead_settings WHERE settings->>'sheetEnabled' = 'true' AND coalesce(settings->>'sheetUrl','') <> ''`,
    );
    for (const { office_id } of rows<{ office_id: string }>(result)) {
      try {
        const r = await syncLeadSheet(office_id);
        if (r.created || r.updated) console.log(`[lead-sheet] ${r.summary}`);
      } catch (error) {
        console.warn("[lead-sheet] sync failed:", (error as Error).message);
      }
    }
  } catch (error) {
    console.warn("[lead-sheet] poll failed:", (error as Error).message);
  } finally {
    polling = false;
  }
}

export function startLeadSheetPoller() {
  if (pollTimer || process.env.LEAD_SHEET_POLL === "off") return;
  setTimeout(() => void pollAll(), 15_000);
  pollTimer = setInterval(() => void pollAll(), POLL_MS);
}

export async function saveLeadSheetSettings(
  officeId: string,
  input: { sheetUrl?: string | null; sheetEnabled?: boolean },
) {
  if (input.sheetUrl && !parseSheetUrl(input.sheetUrl)) throw new Error("That isn't a Google Sheets link.");
  const patch: Record<string, unknown> = {};
  if (input.sheetUrl !== undefined) patch.sheetUrl = input.sheetUrl?.trim() || null;
  if (input.sheetEnabled !== undefined) patch.sheetEnabled = input.sheetEnabled;
  await patchSettings(officeId, patch);
}
