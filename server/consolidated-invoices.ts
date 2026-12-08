/**
 * Consolidated invoices: bill one customer / business for many shipments over a period
 * (weekly or monthly). Stored in the existing `invoices` table (invoice_type = 'consolidated',
 * shipment_id = NULL) with one `invoice_items` row per shipment.
 *
 * Which shipments belong to a customer:
 *   1. shipments.booked_by_customer_id = customer   (From / shipper set in Hub)
 *   2. shipments.customer_id = customer             (legacy address-book link)
 *   3. sender phone = customer phone, when the shipment has no From customer yet
 *      (most pulled Delhivery / World First shipments). Generating the invoice links these
 *      shipments to the customer (booked_by_customer_id) so they are tracked from then on.
 *
 * Nothing is billed twice: a partial unique index allows each shipment on only one live
 * (is_void = false) invoice line. Cancelling an invoice voids its lines.
 */
import { jsPDF } from "jspdf";
import fs from "fs";
import path from "path";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  branches,
  customers,
  invoiceItems,
  invoices,
  offices,
  shipments,
  type Customer,
  type Invoice,
  type InvoiceBillTo,
  type InvoiceItem,
  type Office,
  type Shipment,
} from "@shared/schema";
import { mergeDocumentSettings } from "@shared/document-template";
import {
  computeInvoiceCharges,
  defaultInvoiceCharges,
  fuelLabel,
  gstLabel,
  invoiceChargeSettingsSchema,
  invoiceChargesFromRow,
  normalizeInvoiceCharges,
  supplyTypeNote,
  rescaleLineGst,
  type InvoiceChargeSettings,
} from "@shared/invoice-charges";
import { normalizePublicAppBaseUrl } from "@shared/whatsapp";
import { db } from "./db";
import { ensureHubBookingColumns, ensureInvoiceColumns } from "./storage";
import { shipmentInvoiceTotals } from "./shipment-invoice-pdf";
import { shipmentInvoiceUrl } from "./shipment-links";
import { isEmailConfigured, sendTransactionalEmail } from "./integrations/email";

export const CONSOLIDATED_INVOICE_PREFIX = "XGCI-";

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** undefined = Command (all stores); null = Hub with no store; string = that store only. */
export type StoreScope = { officeId: string; branchId?: string | null };

export class ConsolidatedInvoiceError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Runtime schema guard. Callers that pass their own transaction own the schema themselves. */
async function ensureSchema(dbx: unknown) {
  if (dbx !== db) return;
  await ensureHubBookingColumns();
  await ensureInvoiceColumns();
}

const toN = (v: unknown): number => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const phone10 = (v?: string | null) => (v || "").replace(/\D/g, "").slice(-10);

// ---------------------------------------------------------------------------
// Period (dates are India calendar days; the DB stores UTC wall time)
// ---------------------------------------------------------------------------

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** [start, end) as UTC instants for India calendar days `from`..`to` inclusive. */
export function periodBounds(from: string, to: string): { start: Date; end: Date } {
  const parse = (value: string) => {
    const [y, m, d] = value.split("-").map(Number);
    return Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
  };
  const start = parse(from);
  const end = parse(to) + DAY_MS;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new ConsolidatedInvoiceError(400, "Pick a valid period (the end date must be on or after the start date).");
  }
  if (end - start > 370 * DAY_MS) {
    throw new ConsolidatedInvoiceError(400, "A consolidated invoice can cover at most one year.");
  }
  return { start: new Date(start), end: new Date(end) };
}

// Pass instants as ISO text cast to timestamp so they compare in UTC wall time like the stored values.
const ts = (d: Date) => sql`${d.toISOString()}::timestamp`;
const shipmentDate = sql`coalesce(${shipments.bookedAt}, ${shipments.createdAt})`;

function storeFilter(scope: StoreScope) {
  if (scope.branchId === null) return and(eq(shipments.officeId, scope.officeId), sql`false`);
  if (scope.branchId) return and(eq(shipments.officeId, scope.officeId), eq(shipments.branchId, scope.branchId));
  return eq(shipments.officeId, scope.officeId);
}

function canAccessBranch(scope: StoreScope, branchId?: string | null) {
  if (scope.branchId === undefined) return true;
  if (!scope.branchId) return false;
  return !branchId || branchId === scope.branchId;
}

// ---------------------------------------------------------------------------
// Shipment lines
// ---------------------------------------------------------------------------

export type CandidateShipment = {
  id: string;
  bookingNumber: string;
  awbNumber: string | null;
  shippedAt: string | null;
  origin: string;
  destination: string;
  receiverName: string;
  weight: number;
  status: string;
  courierName: string | null;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  matchedBy: "customer" | "sender_phone" | "manual";
  billedOn: { invoiceId: string; invoiceNumber: string } | null;
};

function lineFromShipment(shipment: Shipment, gstRate: number) {
  const totals = shipmentInvoiceTotals(shipment, gstRate);
  return {
    bookingNumber: shipment.bookingNumber,
    awbNumber: shipment.awbNumber || shipment.externalAwb || null,
    shippedAt: shipment.bookedAt || shipment.createdAt || null,
    origin: [shipment.senderCity, shipment.senderPincode].filter(Boolean).join(" ") || shipment.senderState || "-",
    destination:
      [shipment.receiverCity, shipment.receiverPincode].filter(Boolean).join(" ") ||
      shipment.destinationCountry ||
      shipment.receiverState ||
      "-",
    receiverName: shipment.receiverName,
    weight: toN(shipment.chargeableWeight) || toN(shipment.weight),
    subtotal: round2(totals.subtotal),
    gstAmount: round2(totals.gstAmount),
    totalAmount: round2(totals.totalAmount),
  };
}

async function officeGstRate(officeId: string, dbx: Executor = db): Promise<number> {
  const [office] = await dbx.select().from(offices).where(eq(offices.id, officeId)).limit(1);
  return mergeDocumentSettings((office as (Office & { documentSettings?: unknown }) | undefined)?.documentSettings).gstRate;
}

async function billedOnMap(shipmentIds: string[], dbx: Executor = db) {
  const out = new Map<string, { invoiceId: string; invoiceNumber: string }>();
  if (shipmentIds.length === 0) return out;
  const rows = await dbx
    .select({ shipmentId: invoiceItems.shipmentId, invoiceId: invoices.id, invoiceNumber: invoices.invoiceNumber })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
    .where(and(inArray(invoiceItems.shipmentId, shipmentIds), eq(invoiceItems.isVoid, false)));
  for (const row of rows) out.set(row.shipmentId, { invoiceId: row.invoiceId, invoiceNumber: row.invoiceNumber });
  return out;
}

async function loadCustomer(scope: StoreScope, customerId: string, dbx: Executor = db): Promise<Customer> {
  const [customer] = await dbx.select().from(customers).where(eq(customers.id, customerId)).limit(1);
  if (!customer || customer.officeId !== scope.officeId || !canAccessBranch(scope, customer.branchId)) {
    throw new ConsolidatedInvoiceError(404, "Customer not found");
  }
  return customer;
}

function toCandidate(
  shipment: Shipment & { courierName?: string | null },
  gstRate: number,
  matchedBy: CandidateShipment["matchedBy"],
  billedOn: CandidateShipment["billedOn"],
): CandidateShipment {
  const line = lineFromShipment(shipment, gstRate);
  return {
    id: shipment.id,
    ...line,
    shippedAt: line.shippedAt ? new Date(line.shippedAt).toISOString() : null,
    status: shipment.status,
    courierName: shipment.courierName ?? null,
    matchedBy,
    billedOn,
  };
}

/** Every shipment for this customer in the period, with amounts and any invoice it is already on. */
export async function listCandidateShipments(
  scope: StoreScope,
  input: { customerId: string; from: string; to: string },
  dbx: Executor = db,
): Promise<{ customer: Customer; shipments: CandidateShipment[]; phoneMatching: boolean }> {
  await ensureSchema(dbx);
  const customer = await loadCustomer(scope, input.customerId, dbx);
  const { start, end } = periodBounds(input.from, input.to);
  // The sender is usually the store itself: never match by phone when the customer shares
  // the office or a store phone, or every walk-in parcel would land on this customer.
  const storePhones = new Set(
    [
      ...(await dbx.select({ phone: offices.phone }).from(offices).where(eq(offices.id, scope.officeId))),
      ...(await dbx.select({ phone: branches.phone }).from(branches).where(eq(branches.officeId, scope.officeId))),
    ]
      .map((r) => phone10(r.phone))
      .filter((p) => p.length === 10),
  );
  const customerPhone = phone10(customer.phone);
  const phone = storePhones.has(customerPhone) ? "" : customerPhone;

  const linkMatch = or(eq(shipments.bookedByCustomerId, customer.id), eq(shipments.customerId, customer.id));
  const phoneMatch =
    phone.length === 10
      ? and(
          isNull(shipments.bookedByCustomerId),
          sql`right(regexp_replace(coalesce(${shipments.senderPhone}, ''), '\\D', '', 'g'), 10) = ${phone}`,
        )
      : undefined;

  const rows = await dbx
    .select()
    .from(shipments)
    .where(
      and(
        storeFilter(scope),
        phoneMatch ? or(linkMatch, phoneMatch) : linkMatch,
        sql`${shipmentDate} >= ${ts(start)}`,
        sql`${shipmentDate} < ${ts(end)}`,
        ne(shipments.status, "cancelled"),
      ),
    )
    .orderBy(asc(shipmentDate));

  const gstRate = await officeGstRate(scope.officeId, dbx);
  const billed = await billedOnMap(rows.map((r) => r.id), dbx);
  return {
    customer,
    phoneMatching: phone.length === 10,
    shipments: rows.map((s) =>
      toCandidate(
        s,
        gstRate,
        s.bookedByCustomerId === customer.id || s.customerId === customer.id ? "customer" : "sender_phone",
        billed.get(s.id) ?? null,
      ),
    ),
  };
}

/** Find one shipment by booking ID / AWB to add to an invoice by hand. */
export async function lookupShipmentForInvoice(scope: StoreScope, query: string, dbx: Executor = db) {
  await ensureSchema(dbx);
  const q = query.trim();
  if (q.length < 3) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await dbx
    .select()
    .from(shipments)
    .where(
      and(
        storeFilter(scope),
        or(
          sql`${shipments.bookingNumber} ilike ${pattern}`,
          sql`${shipments.awbNumber} ilike ${pattern}`,
          sql`${shipments.externalAwb} ilike ${pattern}`,
        ),
      ),
    )
    .orderBy(desc(shipmentDate))
    .limit(8);
  const gstRate = await officeGstRate(scope.officeId, dbx);
  const billed = await billedOnMap(rows.map((r) => r.id), dbx);
  return rows.map((s) => toCandidate(s, gstRate, "manual", billed.get(s.id) ?? null));
}

// ---------------------------------------------------------------------------
// Create / read / cancel
// ---------------------------------------------------------------------------

export const createConsolidatedInvoiceSchema = z.object({
  customerId: z.string().min(1),
  from: dateOnly,
  to: dateOnly,
  shipmentIds: z.array(z.string().min(1)).min(1, "Tick at least one shipment").max(1000),
  notes: z.string().max(2000).optional().nullable(),
  charges: invoiceChargeSettingsSchema.partial().optional(),
});

/** Stored invoice columns for a set of charges and its totals. */
function chargeColumns(charges: InvoiceChargeSettings, totals: ReturnType<typeof computeInvoiceCharges>) {
  return {
    fuelMode: charges.fuelMode,
    fuelValue: charges.fuelValue.toFixed(2),
    fuelAmount: totals.fuelAmount.toFixed(2),
    gstMode: charges.gstMode,
    gstValue: charges.gstValue.toFixed(2),
    supplyType: charges.supplyType,
    lutNumber: charges.lutNumber.trim() || null,
    subtotal: totals.subtotal.toFixed(2),
    gstAmount: totals.gstAmount.toFixed(2),
    totalAmount: totals.totalAmount.toFixed(2),
  };
}

function billToFromCustomer(customer: Customer): InvoiceBillTo {
  return {
    name: customer.name,
    phone: customer.phone || null,
    email: customer.email || null,
    address: customer.address || null,
    city: customer.city || null,
    state: customer.state || null,
    pincode: customer.pincode || null,
    gstNumber: customer.gstNumber || null,
    customerType: customer.customerType || null,
  };
}

async function allocateInvoiceNumber(dbx: Executor, issuedAt: Date): Promise<string> {
  const ist = new Date(issuedAt.getTime() + IST_OFFSET_MS);
  const prefix = `${CONSOLIDATED_INVOICE_PREFIX}${String(ist.getUTCFullYear()).slice(-2)}${String(ist.getUTCMonth() + 1).padStart(2, "0")}-`;
  await dbx.execute(sql`
    CREATE TABLE IF NOT EXISTS booking_number_sequences (
      prefix varchar(32) PRIMARY KEY,
      next_seq integer NOT NULL DEFAULT 1,
      updated_at timestamp DEFAULT now()
    )
  `);
  const result = await dbx.execute(sql`
    INSERT INTO booking_number_sequences (prefix, next_seq)
    VALUES (${prefix}, 1)
    ON CONFLICT (prefix) DO UPDATE
    SET next_seq = booking_number_sequences.next_seq + 1, updated_at = now()
    RETURNING next_seq
  `);
  const rows = (result as unknown as { rows?: Array<{ next_seq?: number | string }> }).rows || [];
  const seq = Math.max(1, Number(rows[0]?.next_seq) || 1);
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export async function createConsolidatedInvoice(
  scope: StoreScope,
  raw: unknown,
  userId: string | null,
  dbx: Executor = db,
): Promise<Invoice> {
  await ensureSchema(dbx);
  const input = createConsolidatedInvoiceSchema.parse(raw);
  const shipmentIds = Array.from(new Set(input.shipmentIds));
  const { start, end } = periodBounds(input.from, input.to);

  const run = async (tx: Executor) => {
    const customer = await loadCustomer(scope, input.customerId, tx);
    const rows = await tx
      .select()
      .from(shipments)
      .where(and(storeFilter(scope), inArray(shipments.id, shipmentIds)));
    if (rows.length !== shipmentIds.length) {
      throw new ConsolidatedInvoiceError(404, "Some shipments were not found in this store.");
    }
    const cancelled = rows.filter((r) => r.status === "cancelled");
    if (cancelled.length) {
      throw new ConsolidatedInvoiceError(
        400,
        `Cancelled shipments can't be billed: ${cancelled.map((r) => r.bookingNumber).join(", ")}`,
      );
    }
    const billed = await billedOnMap(shipmentIds, tx);
    if (billed.size) {
      const list = rows
        .filter((r) => billed.has(r.id))
        .map((r) => ({ shipmentId: r.id, bookingNumber: r.bookingNumber, ...billed.get(r.id)! }));
      throw new ConsolidatedInvoiceError(
        409,
        `Already billed: ${list.map((l) => `${l.bookingNumber} (on ${l.invoiceNumber})`).join(", ")}. Untick them and try again.`,
        { alreadyBilled: list },
      );
    }

    const gstRate = await officeGstRate(scope.officeId, tx);
    const ordered = [...rows].sort(
      (a, b) =>
        new Date(a.bookedAt || a.createdAt || 0).getTime() - new Date(b.bookedAt || b.createdAt || 0).getTime(),
    );
    const lines = ordered.map((s) => ({ shipment: s, line: lineFromShipment(s, gstRate) }));
    const charges: InvoiceChargeSettings = normalizeInvoiceCharges({
      ...defaultInvoiceCharges(gstRate),
      ...(input.charges || {}),
    });
    const totals = computeInvoiceCharges(
      lines.map((l) => l.line),
      charges,
    );
    const now = new Date();
    const invoiceNumber = await allocateInvoiceNumber(tx, now);
    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));

    const [invoice] = await tx
      .insert(invoices)
      .values({
        invoiceType: "consolidated",
        shipmentId: null,
        officeId: scope.officeId,
        branchId: scope.branchId || customer.branchId || (branchIds.length === 1 ? branchIds[0] : null),
        customerId: customer.id,
        billTo: billToFromCustomer(customer),
        periodStart: start,
        periodEnd: new Date(end.getTime() - 1),
        status: "issued",
        notes: input.notes?.trim() || null,
        createdByUserId: userId,
        invoiceNumber,
        invoiceDate: now,
        ...chargeColumns(charges, totals),
      })
      .returning();

    await tx.insert(invoiceItems).values(
      lines.map(({ shipment, line }, position) => ({
        invoiceId: invoice.id,
        shipmentId: shipment.id,
        position,
        bookingNumber: line.bookingNumber,
        awbNumber: line.awbNumber,
        shippedAt: line.shippedAt ? new Date(line.shippedAt) : null,
        origin: line.origin.slice(0, 255),
        destination: line.destination.slice(0, 255),
        receiverName: (line.receiverName || "").slice(0, 255) || null,
        weight: line.weight ? line.weight.toFixed(2) : null,
        subtotal: line.subtotal.toFixed(2),
        gstAmount: line.gstAmount.toFixed(2),
        totalAmount: line.totalAmount.toFixed(2),
      })),
    );

    // Phone-matched shipments become this customer's (From) so they are tracked from now on.
    await tx
      .update(shipments)
      .set({ bookedByCustomerId: customer.id })
      .where(and(inArray(shipments.id, shipmentIds), isNull(shipments.bookedByCustomerId)));

    return invoice;
  };

  try {
    return await (dbx as typeof db).transaction(run);
  } catch (error) {
    if ((error as { code?: string })?.code === "23505") {
      throw new ConsolidatedInvoiceError(409, "One of these shipments was just billed on another invoice. Refresh and try again.");
    }
    throw error;
  }
}

export type ConsolidatedInvoiceSummary = Invoice & { itemCount: number };

export async function listConsolidatedInvoices(scope: StoreScope, dbx: Executor = db): Promise<ConsolidatedInvoiceSummary[]> {
  await ensureSchema(dbx);
  if (scope.branchId === null) return [];
  const rows = await dbx
    .select({
      invoice: invoices,
      itemCount: sql<number>`(select count(*)::int from invoice_items ii where ii.invoice_id = "invoices"."id")`,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.officeId, scope.officeId),
        eq(invoices.invoiceType, "consolidated"),
        scope.branchId ? eq(invoices.branchId, scope.branchId) : undefined,
      ),
    )
    .orderBy(desc(invoices.createdAt))
    .limit(500);
  return rows.map((r) => ({ ...r.invoice, itemCount: Number(r.itemCount) || 0 }));
}

export type ConsolidatedInvoiceDetail = {
  invoice: Invoice;
  items: InvoiceItem[];
  office: Office;
  billTo: InvoiceBillTo;
};

async function loadDetail(invoice: Invoice, dbx: Executor = db): Promise<ConsolidatedInvoiceDetail> {
  const items = await dbx
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, invoice.id))
    .orderBy(asc(invoiceItems.position));
  const [office] = await dbx.select().from(offices).where(eq(offices.id, invoice.officeId || "")).limit(1);
  if (!office) throw new ConsolidatedInvoiceError(404, "Invoice not found");
  const billTo = (invoice.billTo as InvoiceBillTo | null) || { name: "Customer" };
  return { invoice, items, office, billTo };
}

export async function getConsolidatedInvoice(scope: StoreScope, id: string, dbx: Executor = db) {
  await ensureSchema(dbx);
  const [invoice] = await dbx.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (
    !invoice ||
    invoice.invoiceType !== "consolidated" ||
    invoice.officeId !== scope.officeId ||
    !canAccessBranch(scope, invoice.branchId)
  ) {
    throw new ConsolidatedInvoiceError(404, "Invoice not found");
  }
  return loadDetail(invoice, dbx);
}

export async function getConsolidatedInvoiceByNumber(invoiceNumber: string, dbx: Executor = db) {
  await ensureSchema(dbx);
  const [invoice] = await dbx
    .select()
    .from(invoices)
    .where(and(eq(invoices.invoiceNumber, invoiceNumber), eq(invoices.invoiceType, "consolidated")))
    .limit(1);
  return invoice ? loadDetail(invoice, dbx) : null;
}

export const updateConsolidatedInvoiceSchema = z.object({
  charges: invoiceChargeSettingsSchema,
  /** New freight amount per line (GST on the line keeps its ratio). Lines not listed are unchanged. */
  lines: z
    .array(z.object({ id: z.string().min(1), subtotal: z.coerce.number().min(0).max(100_000_000) }))
    .max(1000)
    .optional(),
  notes: z.string().max(2000).optional().nullable(),
});

/** Staff edits on an issued invoice: line amounts, fuel surcharge, GST. Totals are recomputed here. */
export async function updateConsolidatedInvoice(scope: StoreScope, id: string, raw: unknown, dbx: Executor = db) {
  const input = updateConsolidatedInvoiceSchema.parse(raw);
  const { invoice, items } = await getConsolidatedInvoice(scope, id, dbx);
  if (invoice.status === "cancelled") {
    throw new ConsolidatedInvoiceError(409, "A cancelled invoice can't be edited.");
  }
  const edits = new Map((input.lines || []).map((l) => [l.id, round2(l.subtotal)]));
  for (const lineId of Array.from(edits.keys())) {
    if (!items.some((item) => item.id === lineId)) {
      throw new ConsolidatedInvoiceError(400, "One of the edited lines is not on this invoice.");
    }
  }
  const nextItems = items.map((item) => {
    const current = { subtotal: toN(item.subtotal), gstAmount: toN(item.gstAmount) };
    const subtotal = edits.get(item.id);
    if (subtotal === undefined || subtotal === current.subtotal) return { item, ...current, changed: false };
    const gstAmount = rescaleLineGst(current, subtotal);
    return { item, subtotal, gstAmount, changed: true };
  });
  const charges = normalizeInvoiceCharges(input.charges);
  const totals = computeInvoiceCharges(nextItems, charges);
  return (dbx as typeof db).transaction(async (tx) => {
    for (const row of nextItems.filter((r) => r.changed)) {
      await tx
        .update(invoiceItems)
        .set({
          subtotal: row.subtotal.toFixed(2),
          gstAmount: row.gstAmount.toFixed(2),
          totalAmount: round2(row.subtotal + row.gstAmount).toFixed(2),
        })
        .where(eq(invoiceItems.id, row.item.id));
    }
    const [updated] = await tx
      .update(invoices)
      .set({
        ...chargeColumns(charges, totals),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, id))
      .returning();
    return updated;
  });
}

export async function cancelConsolidatedInvoice(scope: StoreScope, id: string, dbx: Executor = db) {
  const { invoice } = await getConsolidatedInvoice(scope, id, dbx);
  if (invoice.status === "cancelled") return invoice;
  return (dbx as typeof db).transaction(async (tx) => {
    await tx.update(invoiceItems).set({ isVoid: true }).where(eq(invoiceItems.invoiceId, id));
    const [updated] = await tx
      .update(invoices)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();
    return updated;
  });
}

// ---------------------------------------------------------------------------
// PDF (same look as the per-shipment XGoo invoice: server/shipment-invoice-pdf.ts)
// ---------------------------------------------------------------------------

const money = (n: number): string => `${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const docDate = (value: Date | string | null | undefined): string => {
  const d = value ? new Date(value) : new Date();
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
};

let logoDataUrl: string | null | undefined;
function xgooLogo(): string | null {
  if (logoDataUrl !== undefined) return logoDataUrl;
  try {
    const file = path.join(process.cwd(), "attached_assets", "XGoo-Logo-Build_20251130_080529_0001_1770959369961.png");
    logoDataUrl = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    logoDataUrl = null;
  }
  return logoDataUrl;
}

export function consolidatedInvoiceFileName(invoice: Pick<Invoice, "invoiceNumber">): string {
  return `XGoo-Invoice-${invoice.invoiceNumber}.pdf`;
}

export function buildConsolidatedInvoicePdf(detail: ConsolidatedInvoiceDetail): Buffer {
  const { invoice, items, office, billTo } = detail;
  const settings = mergeDocumentSettings((office as Office & { documentSettings?: unknown }).documentSettings);
  const charges = invoiceChargesFromRow(invoice, settings.gstRate);
  const brand = settings.brandColor || "#FF4907";
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const L = 12;
  const R = 198;
  const W = R - L;
  const PAGE_BOTTOM = 282;
  let y = 12;

  const text = (
    value: string,
    x: number,
    yy: number,
    opts?: { bold?: boolean; size?: number; align?: "left" | "right" | "center"; color?: string },
  ) => {
    doc.setFont("helvetica", opts?.bold ? "bold" : "normal");
    doc.setFontSize(opts?.size ?? 9);
    doc.setTextColor(opts?.color || "#000000");
    doc.text(value, x, yy, { align: opts?.align || "left" });
  };
  doc.setDrawColor(0);
  doc.setLineWidth(0.3);

  // Title row
  const logo = xgooLogo();
  if (logo) {
    try {
      doc.addImage(logo, "PNG", L + 2, y, 14, 14);
    } catch {
      /* optional */
    }
  }
  text("Invoice", L + 19, y + 7, { bold: true, size: 18, color: brand });
  text(office.name, L + 19, y + 12, { size: 8, color: "#555555" });
  text("Invoice No", 132, y + 4, { bold: true });
  text(invoice.invoiceNumber, R - 2, y + 4, { bold: true, align: "right" });
  text("Date", 132, y + 9, { bold: true });
  text(docDate(invoice.invoiceDate || invoice.createdAt), R - 2, y + 9, { align: "right" });
  text("Period", 132, y + 14, { bold: true });
  text(`${docDate(invoice.periodStart)} - ${docDate(invoice.periodEnd)}`, R - 2, y + 14, { align: "right", size: 8 });
  y += 18;
  doc.line(L, y, R, y);
  if (invoice.status === "cancelled") {
    text("CANCELLED", 105, y + 70, { bold: true, size: 48, align: "center", color: "#DC2626" });
  }

  // Office header
  y += 6;
  text(office.name.toUpperCase(), 105, y, { bold: true, size: 11, align: "center" });
  const officeLines = [
    office.address || "",
    [office.city, office.state, office.pincode].filter(Boolean).join(", "),
    [office.phone ? `Ph:No: ${office.phone}` : "", office.gstNumber ? `GST:No: ${office.gstNumber}` : ""]
      .filter(Boolean)
      .join("    "),
  ].filter((l) => l.trim());
  for (const line of officeLines) {
    for (const wrapped of doc.splitTextToSize(line, W - 10) as string[]) {
      y += 4.5;
      text(wrapped, 105, y, { size: 8, align: "center" });
    }
  }
  y += 4;
  doc.line(L, y, R, y);

  // SEZ declaration
  const sezNote = supplyTypeNote(charges);
  if (sezNote) {
    const noteLines = doc.splitTextToSize(sezNote, W - 6) as string[];
    const noteH = noteLines.length * 4 + 4;
    y += 3;
    doc.setFillColor(255, 244, 237);
    doc.rect(L, y, W, noteH, "F");
    doc.rect(L, y, W, noteH);
    noteLines.forEach((l, i) => text(l, 105, y + 5 + i * 4, { bold: true, size: 8, align: "center" }));
    y += noteH;
  }

  // Bill to + summary
  y += 4;
  const half = W / 2;
  doc.setFillColor(240, 240, 240);
  doc.rect(L, y, W, 7, "F");
  doc.rect(L, y, W, 7);
  text("Bill To", L + 2, y + 5, { bold: true });
  text("Summary", L + half + 2, y + 5, { bold: true });
  const billLines = [
    ...(doc.splitTextToSize(billTo.name.toUpperCase(), half - 4) as string[]),
    ...[
      billTo.address || "",
      [billTo.city, billTo.state, billTo.pincode].filter(Boolean).join(" - "),
      billTo.phone ? `Ph: ${billTo.phone}` : "",
      billTo.email || "",
      billTo.gstNumber ? `GSTIN: ${billTo.gstNumber}` : "",
    ]
      .filter((l) => l.trim())
      .flatMap((l) => doc.splitTextToSize(l, half - 4) as string[]),
  ];
  const summaryLines = [
    `Shipments: ${items.length}`,
    `Billing period: ${docDate(invoice.periodStart)} to ${docDate(invoice.periodEnd)}`,
    `Amount due: Rs. ${money(toN(invoice.totalAmount))}`,
  ];
  const boxH = Math.max(billLines.length, summaryLines.length) * 4 + 6;
  doc.rect(L, y + 7, half, boxH);
  doc.rect(L + half, y + 7, half, boxH);
  billLines.forEach((l, i) => text(l, L + 2, y + 12 + i * 4, { bold: i === 0, size: i === 0 ? 9 : 8 }));
  summaryLines.forEach((l, i) => text(l, L + half + 2, y + 12 + i * 4, { bold: i === 2, size: 8 }));
  y += 7 + boxH + 4;

  // Shipments table
  const cols = [
    { label: "#", x: L, w: 8, align: "left" as const },
    { label: "Date", x: L + 8, w: 20, align: "left" as const },
    { label: "Booking ID", x: L + 28, w: 34, align: "left" as const },
    { label: "Route", x: L + 62, w: 58, align: "left" as const },
    { label: "Wt (Kg)", x: L + 120, w: 16, align: "right" as const },
    { label: "Amount", x: L + 136, w: 24, align: "right" as const },
    { label: "Total", x: L + 160, w: 26, align: "right" as const },
  ];
  const drawHeader = () => {
    doc.setFillColor(240, 240, 240);
    doc.rect(L, y, W, 7, "F");
    doc.rect(L, y, W, 7);
    cols.forEach((c) =>
      text(c.label, c.align === "right" ? c.x + c.w - 2 : c.x + 2, y + 5, { bold: true, size: 8, align: c.align }),
    );
    y += 7;
  };
  text("Shipments", L, y - 1, { bold: true, size: 9 });
  y += 1;
  drawHeader();
  items.forEach((item, i) => {
    const route = `${item.origin || "-"} -> ${item.destination || "-"}`;
    const routeLines = doc.splitTextToSize(route, cols[3].w - 4) as string[];
    const h = Math.max(1, routeLines.length) * 3.8 + 3;
    if (y + h > PAGE_BOTTOM) {
      doc.addPage();
      y = 14;
      drawHeader();
    }
    doc.rect(L, y, W, h);
    const cells = [
      String(i + 1),
      docDate(item.shippedAt),
      item.bookingNumber,
      "",
      toN(item.weight) ? toN(item.weight).toFixed(2) : "-",
      money(toN(item.subtotal)),
      money(charges.gstMode === "lines" ? toN(item.totalAmount) : toN(item.subtotal)),
    ];
    cells.forEach((value, ci) => {
      if (ci === 3) return;
      const c = cols[ci];
      text(value, c.align === "right" ? c.x + c.w - 2 : c.x + 2, y + 4.5, { size: 7.5, align: c.align });
    });
    routeLines.forEach((l, j) => text(l, cols[3].x + 2, y + 4.5 + j * 3.8, { size: 7.5 }));
    y += h;
  });
  y += 4;

  // Totals
  if (y + 40 > PAGE_BOTTOM) {
    doc.addPage();
    y = 14;
  }
  const tx = R - 80;
  const totals: Array<[string, string, boolean]> = [
    ["Amount", money(toN(invoice.subtotal)), false],
    ...(toN(invoice.fuelAmount) > 0
      ? [[fuelLabel(charges), money(toN(invoice.fuelAmount)), false] as [string, string, boolean]]
      : []),
    ...(charges.gstMode !== "none"
      ? [[gstLabel(charges), money(toN(invoice.gstAmount)), false] as [string, string, boolean]]
      : []),
    ["Total Amount (Rs.)", money(toN(invoice.totalAmount)), true],
  ];
  totals.forEach(([label, value, bold]) => {
    doc.rect(tx, y, 80, 7);
    doc.line(tx + 44, y, tx + 44, y + 7);
    text(label, tx + 2, y + 5, { bold });
    text(value, R - 2, y + 5, { bold: true, align: "right", size: bold ? 10 : 9 });
    y += 7;
  });
  y += 4;

  // Notes + terms
  const terms = [
    ...(invoice.notes ? (doc.splitTextToSize(`Notes: ${invoice.notes}`, W - 4) as string[]) : []),
    ...(doc.splitTextToSize(settings.termsAndConditions, W - 4) as string[]),
    ...(doc.splitTextToSize(settings.contactNotice, W - 4) as string[]),
  ];
  const termsH = terms.length * 3.6 + 9;
  if (y + termsH + 14 > PAGE_BOTTOM) {
    doc.addPage();
    y = 14;
  }
  doc.rect(L, y, W, termsH);
  text("Terms & Conditions:", L + 2, y + 5, { bold: true, size: 8 });
  terms.forEach((l, i) => text(l, L + 2, y + 9 + i * 3.6, { size: 7.5, color: "#333333" }));
  y += termsH + 4;

  // Footer
  doc.line(L, y, R, y);
  text(`Email: ${settings.contactEmail}`, L, y + 5, { size: 8 });
  text(`Website: ${settings.website}`, R, y + 5, { size: 8, align: "right" });
  if (settings.footerNote) text(settings.footerNote, 105, y + 10, { size: 7.5, align: "center", color: "#555555" });

  const pages = doc.getNumberOfPages();
  if (pages > 1) {
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      text(`${invoice.invoiceNumber} - Page ${p} of ${pages}`, R, 292, { size: 7, align: "right", color: "#777777" });
    }
  }
  return Buffer.from(doc.output("arraybuffer"));
}

// ---------------------------------------------------------------------------
// HTTP routes
// ---------------------------------------------------------------------------

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;

function shareOrigin(req: Request): string {
  const configured = normalizePublicAppBaseUrl(process.env.PUBLIC_APP_URL);
  if (configured) return configured.replace(/\/$/, "");
  return `${req.protocol}://${req.get("host")}`;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof ConsolidatedInvoiceError) {
    return res.status(error.status).json({ message: error.message, ...(error.details ? { details: error.details } : {}) });
  }
  if (error instanceof z.ZodError) {
    return res.status(400).json({ message: error.errors[0]?.message || "Validation error", errors: error.errors });
  }
  console.error(`[consolidated invoices] ${fallback}`, error);
  return res.status(500).json({ message: fallback });
}

export function registerConsolidatedInvoiceRoutes(
  app: Express,
  deps: { isAuthenticated: Middleware; resolveScope: (req: Request) => Promise<StoreScope> },
) {
  const { isAuthenticated, resolveScope } = deps;

  app.get("/api/consolidated-invoices", isAuthenticated, async (req, res) => {
    try {
      res.json(await listConsolidatedInvoices(await resolveScope(req)));
    } catch (error) {
      sendError(res, error, "Failed to load consolidated invoices");
    }
  });

  app.get("/api/consolidated-invoices/candidates", isAuthenticated, async (req, res) => {
    try {
      const query = z
        .object({ customerId: z.string().min(1), from: dateOnly, to: dateOnly })
        .parse(req.query);
      res.json(await listCandidateShipments(await resolveScope(req), query));
    } catch (error) {
      sendError(res, error, "Failed to load shipments");
    }
  });

  app.get("/api/consolidated-invoices/lookup-shipment", isAuthenticated, async (req, res) => {
    try {
      res.json(await lookupShipmentForInvoice(await resolveScope(req), String(req.query.q || "")));
    } catch (error) {
      sendError(res, error, "Failed to find shipment");
    }
  });

  app.post("/api/consolidated-invoices", isAuthenticated, async (req: any, res) => {
    try {
      const invoice = await createConsolidatedInvoice(await resolveScope(req), req.body, req.user?.id ?? null);
      res.status(201).json(invoice);
    } catch (error) {
      sendError(res, error, "Failed to create the invoice");
    }
  });

  app.get("/api/consolidated-invoices/:id", isAuthenticated, async (req, res) => {
    try {
      const detail = await getConsolidatedInvoice(await resolveScope(req), String(req.params.id));
      res.json({
        ...detail,
        shareUrl: shipmentInvoiceUrl(shareOrigin(req), detail.invoice.invoiceNumber),
        emailConfigured: isEmailConfigured(),
      });
    } catch (error) {
      sendError(res, error, "Failed to load the invoice");
    }
  });

  app.get("/api/consolidated-invoices/:id/pdf", isAuthenticated, async (req, res) => {
    try {
      const detail = await getConsolidatedInvoice(await resolveScope(req), String(req.params.id));
      const pdf = buildConsolidatedInvoicePdf(detail);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${req.query.download ? "attachment" : "inline"}; filename="${consolidatedInvoiceFileName(detail.invoice)}"`,
      );
      res.send(pdf);
    } catch (error) {
      sendError(res, error, "Failed to build the invoice PDF");
    }
  });

  app.patch("/api/consolidated-invoices/:id", isAuthenticated, async (req, res) => {
    try {
      res.json(await updateConsolidatedInvoice(await resolveScope(req), String(req.params.id), req.body));
    } catch (error) {
      sendError(res, error, "Failed to update the invoice");
    }
  });

  app.post("/api/consolidated-invoices/:id/cancel", isAuthenticated, async (req, res) => {
    try {
      res.json(await cancelConsolidatedInvoice(await resolveScope(req), String(req.params.id)));
    } catch (error) {
      sendError(res, error, "Failed to cancel the invoice");
    }
  });

  app.post("/api/consolidated-invoices/:id/email", isAuthenticated, async (req, res) => {
    try {
      const detail = await getConsolidatedInvoice(await resolveScope(req), String(req.params.id));
      const to = z.string().email("Enter a valid email address").parse(String(req.body?.to || detail.billTo.email || "").trim());
      if (!isEmailConfigured()) {
        return res.status(409).json({ message: "Email sending is not set up on this server.", configured: false });
      }
      const link = shipmentInvoiceUrl(shareOrigin(req), detail.invoice.invoiceNumber);
      const { invoice, billTo, office, items } = detail;
      const total = `Rs. ${money(toN(invoice.totalAmount))}`;
      const period = `${docDate(invoice.periodStart)} to ${docDate(invoice.periodEnd)}`;
      const subject = `Invoice ${invoice.invoiceNumber} from ${office.name} (${period})`;
      const text = [
        `Dear ${billTo.name},`,
        "",
        `Please find your invoice ${invoice.invoiceNumber} for ${items.length} shipment${items.length === 1 ? "" : "s"} sent between ${period}.`,
        `Total due: ${total}`,
        "",
        `View or download the invoice: ${link}`,
        "",
        `Thank you for shipping with ${office.name}.`,
      ].join("\n");
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      const html = `<p>Dear ${esc(billTo.name)},</p>
<p>Please find your invoice <strong>${esc(invoice.invoiceNumber)}</strong> for ${items.length} shipment${items.length === 1 ? "" : "s"} sent between ${esc(period)}.</p>
<p>Total due: <strong>${esc(total)}</strong></p>
<p><a href="${esc(link)}" style="display:inline-block;padding:10px 16px;background:#FF4907;color:#fff;border-radius:8px;text-decoration:none">View invoice (PDF)</a></p>
<p>Thank you for shipping with ${esc(office.name)}.</p>`;
      const sent = await sendTransactionalEmail({ to, subject, text, html });
      if (!sent) return res.status(502).json({ message: "The email could not be sent." });
      res.json({ sent: true, to });
    } catch (error) {
      sendError(res, error, "Failed to send the email");
    }
  });
}
