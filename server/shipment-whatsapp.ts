/**
 * "Shipment booked" WhatsApp message to the sender and the receiver of a shipment.
 *
 * - Receiver: sent automatically when the shipment lands in Shipments (Hub booking or courier
 *   portal pull). Says who the parcel is from (business name or person) + booking ID + Track
 *   button. Never the invoice.
 * - Sender (with invoice link): NOT automatic. Staff check the shipment / invoice first and press
 *   Send on the shipment page (POST /api/shipments/:id/whatsapp-notify {roles:["sender"]}).
 *   WHATSAPP_AUTO_SEND_SENDER=1 brings back automatic sending to the sender.
 *
 * - Sent once per (shipment, recipient). A row in shipment_whatsapp_notifications is claimed
 *   before sending, so partner syncs, retries and repeated AWB updates never resend.
 * - Always runs in the background; a WhatsApp failure never blocks or fails shipment creation.
 * - Message: name, XGoo booking ID, a signed link to view/download the invoice (sender only) and
 *   a Track shipment link/button (/t/<booking ID>). No AWB / courier / route. Templates with a
 *   DOCUMENT header also get the invoice PDF attached.
 * - Uses the office's existing Meta WhatsApp Cloud API settings (Settings → WhatsApp) and the
 *   "Shipment Booked" automation rules. With no approved template mapped, it falls back to a
 *   plain text message + PDF (Meta only delivers those inside a 24-hour customer-service window).
 * - Dry run (log + record only, nothing sent) when WhatsApp is not configured for the office,
 *   or when WHATSAPP_NOTIFY_DRY_RUN=1.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  branches,
  customers,
  offices,
  shipments,
  shipmentWhatsappNotifications,
  type Shipment,
  type ShipmentWhatsappNotification,
} from "@shared/schema";
import {
  buildAutomationTemplateComponents,
  enrichTemplateForSend,
  getTemplateDefinition,
  mergeWhatsAppSettings,
  normalizePublicAppBaseUrl,
  type WhatsAppSettings,
} from "@shared/whatsapp";
import { db } from "./db";
import { storage } from "./storage";
import {
  configForMessaging,
  formatMetaGraphError,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  uploadWhatsAppMedia,
} from "./integrations/whatsapp";
import { buildShipmentInvoicePdf, invoiceFileName, shipmentHasInvoice } from "./shipment-invoice-pdf";
import { shipmentInvoiceUrl, shipmentTrackShortUrl } from "./shipment-links";

/** Template with a DOCUMENT header — the XGoo invoice PDF is attached. */
const RULE_KEY = "shipment_booked" as const;
/** Same message without a document header — used when there is no invoice amount (e.g. pulled shipments). */
const NO_INVOICE_RULE_KEY = "shipment_booked_no_invoice" as const;
/** Receiver: "a parcel from <sender> is on its way to you" — no invoice. */
const INCOMING_RULE_KEY = "shipment_incoming" as const;

/** Recipients messaged automatically when a shipment is created / gets its AWB. */
function autoRoles(): RecipientRole[] {
  return process.env.WHATSAPP_AUTO_SEND_SENDER === "1" ? ["sender", "receiver"] : ["receiver"];
}

/**
 * Hub bookings get their partner AWB a little after the row is created. The AWB is never shown
 * to customers; waiting for it only confirms the courier booking went through before we say "booked".
 */
const AWB_WAIT_MS = Math.max(
  0,
  Number(process.env.WHATSAPP_SHIPMENT_AWB_WAIT_MINUTES ?? "10") * 60_000,
);
/** Pulled/synced shipments older than this are history, not new bookings: never notify. */
const SYNC_MAX_AGE_MS = Math.max(
  0,
  Number(process.env.WHATSAPP_SYNC_NOTIFY_MAX_AGE_HOURS ?? "48") * 3_600_000,
);

export type RecipientRole = "sender" | "receiver";

export type RecipientOutcome = {
  role: RecipientRole;
  phone: string | null;
  status: "sent" | "dry_run" | "skipped" | "failed" | "already_notified";
  detail?: string;
  messageId?: string | null;
  text?: string;
  template?: string | null;
  /** Invoice PDF file name when one is attached. */
  invoice?: string | null;
  /** Dry run only: where the invoice PDF was written. */
  invoicePath?: string;
};

export type ShipmentWhatsAppResult = {
  shipmentId: string;
  bookingNumber?: string;
  mode: "live" | "dry_run" | "skipped";
  reason?: string;
  recipients: RecipientOutcome[];
};

// ---------------------------------------------------------------------------
// Phone normalisation
// ---------------------------------------------------------------------------

/**
 * Normalise a phone to E.164 (+<country><number>). Indian mobiles get +91.
 * Returns null for missing, placeholder or invalid numbers.
 */
export function normalizePhoneE164(raw?: string | null): string | null {
  const input = (raw || "").trim();
  if (!input) return null;
  const hadPlus = input.startsWith("+");
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (!hadPlus) digits = digits.replace(/^0+/, "");

  // Indian: 10-digit mobile starting 6-9, optionally prefixed with 91.
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) {
    return /^[6-9]/.test(digits.slice(2)) ? `+${digits}` : null;
  }
  // Other countries only when written with an explicit + / 00 prefix.
  if ((hadPlus || input.startsWith("00")) && !digits.startsWith("91")) {
    if (digits.length >= 8 && digits.length <= 15 && !/^0/.test(digits)) return `+${digits}`;
  }
  return null;
}

function isIndiaCountry(country?: string | null): boolean {
  const c = (country || "").trim().toLowerCase();
  return !c || c === "india" || c === "in" || c === "ind" || c === "bharat";
}

/**
 * Receiver phone for WhatsApp. For an overseas receiver, a bare 10-digit number is not an Indian
 * mobile: partner pulls keep only the last 10 digits, so "+44 7911 123456" arrives as 7911123456
 * and would otherwise be sent to +91 7911123456, a stranger. Only an explicit non-+91 number counts.
 */
function receiverPhoneE164(raw: string | null | undefined, country: string | null | undefined): string | null {
  const phone = normalizePhoneE164(raw);
  if (!phone || isIndiaCountry(country)) return phone;
  return phone.startsWith("+91") ? null : phone;
}

function last10(value?: string | null): string {
  return (value || "").replace(/\D/g, "").slice(-10);
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

let tableReady: Promise<void> | null = null;

export function ensureShipmentWhatsappTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS shipment_whatsapp_notifications (
          id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          shipment_id varchar NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
          recipient_role varchar(20) NOT NULL,
          phone varchar(20),
          status varchar(20) NOT NULL DEFAULT 'pending',
          trigger varchar(40),
          template_name varchar(255),
          message_id varchar(255),
          error text,
          attempts integer NOT NULL DEFAULT 0,
          created_at timestamp DEFAULT now(),
          updated_at timestamp DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS uq_shipment_whatsapp_notifications_role
          ON shipment_whatsapp_notifications (shipment_id, recipient_role);
      `);
    })().catch((error) => {
      tableReady = null;
      throw error;
    });
  }
  return tableReady;
}

/** Claim the (shipment, role) slot. Returns false when another call already owns it. */
async function claimSlot(
  shipmentId: string,
  role: RecipientRole,
  phone: string | null,
  trigger: string,
  force: boolean,
): Promise<boolean> {
  if (force) {
    await db
      .insert(shipmentWhatsappNotifications)
      .values({ shipmentId, recipientRole: role, phone, trigger, status: "pending", attempts: 1 })
      .onConflictDoUpdate({
        target: [shipmentWhatsappNotifications.shipmentId, shipmentWhatsappNotifications.recipientRole],
        set: {
          phone,
          trigger,
          status: "pending",
          error: null,
          messageId: null,
          attempts: sql`${shipmentWhatsappNotifications.attempts} + 1`,
          updatedAt: new Date(),
        },
      });
    return true;
  }
  const claimed = await db
    .insert(shipmentWhatsappNotifications)
    .values({ shipmentId, recipientRole: role, phone, trigger, status: "pending", attempts: 1 })
    .onConflictDoNothing()
    .returning({ id: shipmentWhatsappNotifications.id });
  return claimed.length > 0;
}

async function finishSlot(
  shipmentId: string,
  role: RecipientRole,
  patch: Partial<Pick<ShipmentWhatsappNotification, "status" | "messageId" | "error" | "templateName">>,
): Promise<void> {
  await db
    .update(shipmentWhatsappNotifications)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      sql`${shipmentWhatsappNotifications.shipmentId} = ${shipmentId} AND ${shipmentWhatsappNotifications.recipientRole} = ${role}`,
    );
}

export async function getShipmentWhatsAppLog(
  shipmentId: string,
): Promise<ShipmentWhatsappNotification[]> {
  await ensureShipmentWhatsappTable();
  return db
    .select()
    .from(shipmentWhatsappNotifications)
    .where(eq(shipmentWhatsappNotifications.shipmentId, shipmentId));
}

export type ShipmentWhatsAppStatusEntry = {
  sender?: { status: string; updatedAt: Date | null; error: string | null };
  receiver?: { status: string; updatedAt: Date | null; error: string | null };
};

/** Latest WhatsApp status per recipient for a set of shipments in one office (Shipments list icons). */
export async function getShipmentWhatsAppStatusMap(
  officeId: string,
  shipmentIds: string[],
): Promise<Record<string, ShipmentWhatsAppStatusEntry>> {
  if (shipmentIds.length === 0) return {};
  await ensureShipmentWhatsappTable();
  const rows = await db
    .select({
      shipmentId: shipmentWhatsappNotifications.shipmentId,
      role: shipmentWhatsappNotifications.recipientRole,
      status: shipmentWhatsappNotifications.status,
      error: shipmentWhatsappNotifications.error,
      updatedAt: shipmentWhatsappNotifications.updatedAt,
    })
    .from(shipmentWhatsappNotifications)
    .innerJoin(shipments, eq(shipments.id, shipmentWhatsappNotifications.shipmentId))
    .where(and(eq(shipments.officeId, officeId), inArray(shipmentWhatsappNotifications.shipmentId, shipmentIds)));
  const map: Record<string, ShipmentWhatsAppStatusEntry> = {};
  for (const row of rows) {
    if (row.role !== "sender" && row.role !== "receiver") continue;
    (map[row.shipmentId] ||= {})[row.role] = { status: row.status, updatedAt: row.updatedAt, error: row.error };
  }
  return map;
}

/**
 * Meta webhook delivery updates (sent → delivered → read, or failed) for a message we sent.
 * The API call only says Meta accepted the message; this records what actually happened.
 * Never moves backwards (webhooks can arrive out of order); "failed" always wins.
 */
export async function applyShipmentWhatsAppDeliveryStatus(input: {
  messageId: string;
  status: string;
  errorCode?: number;
  errorTitle?: string;
  errorMessage?: string;
}): Promise<void> {
  const status = input.status.toLowerCase();
  if (!["sent", "delivered", "read", "failed"].includes(status)) return;
  await ensureShipmentWhatsappTable();
  const error =
    status === "failed"
      ? `${friendlyMetaDeliveryError(input.errorCode, input.errorMessage || input.errorTitle)}${input.errorCode ? ` (#${input.errorCode})` : ""}`
      : null;
  await db.execute(sql`
    UPDATE shipment_whatsapp_notifications
    SET status = ${status},
        error = ${error},
        updated_at = now()
    WHERE message_id = ${input.messageId}
      AND status <> 'failed'
      AND (CASE status WHEN 'read' THEN 3 WHEN 'delivered' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END)
          < (CASE ${status} WHEN 'failed' THEN 9 WHEN 'read' THEN 3 WHEN 'delivered' THEN 2 ELSE 1 END)
  `);
}

function friendlyMetaDeliveryError(code?: number, message?: string): string {
  switch (code) {
    case 131047:
      return "Not delivered: the customer hasn't messaged us in 24 hours, so WhatsApp only allows an approved template";
    case 131026:
      return "Not delivered: this number is not on WhatsApp or can't receive messages";
    case 131049:
      return "Not delivered: WhatsApp limited marketing messages to this user";
    case 131050:
      return "Not delivered: the customer stopped marketing messages from us";
    case 130472:
      return "Not delivered: the number is part of a WhatsApp experiment";
    default:
      return `Not delivered: ${message || "WhatsApp reported a failure"}`;
  }
}

// ---------------------------------------------------------------------------
// Message content
// ---------------------------------------------------------------------------

function partnerAwb(shipment: Pick<Shipment, "awbNumber" | "externalAwb">): string {
  return (shipment.awbNumber || shipment.externalAwb || "").trim();
}

function publicOrigin(settings: WhatsAppSettings): string {
  // normalizePublicAppBaseUrl keeps the origin only (some offices saved a full image URL here).
  return (
    normalizePublicAppBaseUrl(settings.publicAppBaseUrl) ||
    normalizePublicAppBaseUrl(process.env.PUBLIC_APP_URL) ||
    "https://www.xgoo.in"
  ).replace(/\/$/, "");
}

/**
 * Customers only ever see the XGoo booking ID — never the partner AWB, order ID, courier or route.
 * The tracking link is keyed by booking ID too (/track/<booking ID> resolves it).
 */
type MessageValues = {
  name: string;
  bookingNumber: string;
  /** /t/<booking ID> — smart redirect to the best tracking place. */
  trackUrl: string;
  /** Signed /i/<booking ID>.<sig> link to view / download the invoice PDF (sender only). */
  invoiceUrl: string | null;
};

function buildText(v: MessageValues, attachedPdf: boolean): string {
  return [
    `Hi ${v.name}, your XGoo shipment is booked.`,
    `Booking ID: ${v.bookingNumber}`,
    v.invoiceUrl ? `View or download your invoice: ${v.invoiceUrl}` : null,
    attachedPdf && !v.invoiceUrl ? "Your XGoo invoice is attached." : null,
    `Track your shipment: ${v.trackUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Template body: {{1}} name, {{2}} booking ID, {{3}} link.
 * Templates with a dynamic "Track shipment" URL button use {{3}} for the invoice link (the
 * button carries tracking); older templates without a button use {{3}} for the tracking link,
 * and {{4}} for the invoice link when the template has a fourth body variable.
 */
function bodyParams(v: MessageValues, hasTrackButton: boolean, templateParamCount?: number): string[] {
  if (hasTrackButton) return [v.name, v.bookingNumber, v.invoiceUrl || v.trackUrl];
  const params = [v.name, v.bookingNumber, v.trackUrl];
  if (v.invoiceUrl && (templateParamCount ?? 0) >= 4) params.push(v.invoiceUrl);
  return params;
}

/** The invoice (with prices) goes to the sender only; set WHATSAPP_INVOICE_TO_RECEIVER=1 to also attach it for the receiver. */
function invoiceToReceiver(): boolean {
  return process.env.WHATSAPP_INVOICE_TO_RECEIVER === "1";
}

/**
 * Who the receiver is told the parcel is from. The shipment's sender name is the business name for
 * business shippers (e.g. "M/S MURTHY ENTERPRISES") and the person's name for individuals; the
 * linked customer record can hold a contact person instead, so it is only a fallback.
 */
async function senderDisplayName(shipment: Shipment): Promise<string> {
  const onShipment = shipment.senderName?.trim();
  if (onShipment) return onShipment;
  const customerId = shipment.bookedByCustomerId || shipment.customerId;
  if (customerId) {
    try {
      const [customer] = await db
        .select({ name: customers.name })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (customer?.name?.trim()) return customer.name.trim();
    } catch {
      /* fall through */
    }
  }
  return shipment.senderContactName?.trim() || "your sender";
}

function buildIncomingText(v: { name: string; fromName: string; bookingNumber: string; trackUrl: string }): string {
  return [
    `Hi ${v.name}, a parcel from ${v.fromName} is on its way to you through XGoo Couriers.`,
    `Booking ID: ${v.bookingNumber}`,
    `Track your shipment: ${v.trackUrl}`,
  ].join("\n");
}

type Invoice = { bytes: Buffer; filename: string; mediaId?: string; dryRunPath?: string };

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export async function notifyShipmentCreatedWhatsApp(
  shipmentId: string,
  options: { trigger: string; force?: boolean; dryRun?: boolean; ignoreAge?: boolean; roles?: RecipientRole[] },
): Promise<ShipmentWhatsAppResult> {
  const roles = new Set<RecipientRole>(options.roles?.length ? options.roles : ["sender", "receiver"]);
  await ensureShipmentWhatsappTable();
  const shipment = await storage.getShipment(shipmentId);
  if (!shipment) throw new Error(`Shipment ${shipmentId} not found`);
  const result: ShipmentWhatsAppResult = {
    shipmentId,
    bookingNumber: shipment.bookingNumber,
    mode: "skipped",
    recipients: [],
  };

  if (shipment.isDemo && !options.force) {
    result.reason = "demo shipment";
    return result;
  }
  if (!options.force && !options.ignoreAge && shipment.importSource && shipment.importSource !== "hub") {
    const bookedAt = shipment.bookedAt || shipment.createdAt;
    const ageMs = bookedAt ? Date.now() - new Date(bookedAt).getTime() : 0;
    if (shipment.status === "delivered" || shipment.status === "cancelled") {
      result.reason = `pulled shipment already ${shipment.status}`;
      return result;
    }
    if (ageMs > SYNC_MAX_AGE_MS) {
      result.reason = `pulled shipment booked ${Math.round(ageMs / 3_600_000)}h ago (limit ${SYNC_MAX_AGE_MS / 3_600_000}h)`;
      return result;
    }
  }

  const [office] = await db.select().from(offices).where(eq(offices.id, shipment.officeId)).limit(1);
  const settings = mergeWhatsAppSettings((office as { whatsappSettings?: unknown } | undefined)?.whatsappSettings);
  const rule = settings.automation[RULE_KEY];
  const noInvoiceRule = settings.automation[NO_INVOICE_RULE_KEY];
  const incomingRule = settings.automation[INCOMING_RULE_KEY];
  const config = configForMessaging(settings);

  let dryRunReason: string | null = null;
  if (options.dryRun) dryRunReason = "dry run requested";
  else if (process.env.WHATSAPP_NOTIFY_DRY_RUN === "1") dryRunReason = "WHATSAPP_NOTIFY_DRY_RUN=1";
  else if (!settings.enabled) dryRunReason = "WhatsApp is turned off for this office";
  else if (!config) dryRunReason = "WhatsApp Phone Number ID / access token not set for this office";

  // Automation switches only stop automatic sends; staff pressing Send (force) always goes out.
  if (!dryRunReason && !options.force) {
    if (roles.has("sender") && rule && !rule.enabled) roles.delete("sender");
    if (roles.has("receiver") && incomingRule && !incomingRule.enabled) roles.delete("receiver");
    if (roles.size === 0) {
      result.reason = "Shipment WhatsApp automation is turned off in WhatsApp settings";
      return result;
    }
  }
  result.mode = dryRunReason ? "dry_run" : "live";
  result.reason = dryRunReason || undefined;

  const origin = publicOrigin(settings);
  const hasInvoice = Boolean(office) && shipmentHasInvoice(shipment);
  const values: Omit<MessageValues, "name" | "invoiceUrl"> = {
    bookingNumber: shipment.bookingNumber,
    trackUrl: shipmentTrackShortUrl(origin, shipment.bookingNumber),
  };
  const invoiceUrl = hasInvoice ? shipmentInvoiceUrl(origin, shipment.bookingNumber) : null;

  // Invoice PDF: built once per shipment, uploaded once, reused for both recipients.
  let invoice: Invoice | null | undefined;
  const getInvoice = async (): Promise<Invoice | null> => {
    if (invoice !== undefined) return invoice;
    invoice = null;
    if (!office || !hasInvoice) return invoice;
    const built: Invoice = {
      bytes: buildShipmentInvoicePdf(shipment, office),
      filename: invoiceFileName(shipment),
    };
    if (dryRunReason || !config) {
      const dir = path.join(os.tmpdir(), "xgoo-whatsapp-dry-run");
      fs.mkdirSync(dir, { recursive: true });
      built.dryRunPath = path.join(dir, built.filename);
      fs.writeFileSync(built.dryRunPath, built.bytes);
    } else {
      built.mediaId = await uploadWhatsAppMedia(config, {
        bytes: built.bytes,
        mimeType: "application/pdf",
        filename: built.filename,
      });
    }
    invoice = built;
    return invoice;
  };

  let senderPhone = normalizePhoneE164(shipment.senderPhone);
  const receiverPhone = receiverPhoneE164(shipment.receiverPhone, shipment.receiverCountry);
  // Partner pulls with no sender mobile (World First always, Delhivery sometimes) store the
  // office / branch phone as the sender. That is us, not the customer: never message it.
  let senderIsOfficePhone = false;
  if (senderPhone && shipment.importSource && shipment.importSource !== "hub") {
    const own = new Set([last10(office?.phone)]);
    if (shipment.branchId) {
      const [branch] = await db
        .select({ phone: branches.phone })
        .from(branches)
        .where(eq(branches.id, shipment.branchId))
        .limit(1);
      own.add(last10(branch?.phone));
    }
    own.delete("");
    if (own.has(last10(senderPhone))) {
      senderIsOfficePhone = true;
      senderPhone = null;
    }
  }
  const fromName = roles.has("receiver") ? await senderDisplayName(shipment) : "";
  const parties = ([
    { role: "sender", name: shipment.senderName?.trim() || "Customer", phone: senderPhone, rawPhone: shipment.senderPhone || "" },
    { role: "receiver", name: shipment.receiverName?.trim() || "Customer", phone: receiverPhone, rawPhone: shipment.receiverPhone || "" },
  ] as Array<{ role: RecipientRole; name: string; phone: string | null; rawPhone: string }>).filter((p) => roles.has(p.role));

  const templateMeta = (name: string, languageCode?: string) =>
    name ? enrichTemplateForSend(getTemplateDefinition(settings.templates, name, languageCode), name, settings) : undefined;
  const isDocumentTemplate = (name: string, languageCode?: string) =>
    (templateMeta(name, languageCode)?.headerFormat || "").toUpperCase() === "DOCUMENT";

  for (const party of parties) {
    const outcome: RecipientOutcome = { role: party.role, phone: party.phone, status: "skipped" };
    result.recipients.push(outcome);

    if (!(await claimSlot(shipment.id, party.role, party.phone, options.trigger, Boolean(options.force)))) {
      outcome.status = "already_notified";
      continue;
    }

    if (!party.phone) {
      outcome.detail =
        party.role === "sender" && senderIsOfficePhone
          ? "no sender mobile from the courier partner (the office's own number is on file)"
          : party.role === "receiver" && normalizePhoneE164(party.rawPhone) && !isIndiaCountry(shipment.receiverCountry)
            ? `overseas receiver phone "${party.rawPhone}" has no country code`
            : party.rawPhone
              ? `invalid phone "${party.rawPhone}"`
              : "no phone";
      await finishSlot(shipment.id, party.role, { status: "skipped", error: outcome.detail });
      continue;
    }
    if (party.role === "receiver" && party.phone === senderPhone) {
      outcome.detail = "same phone as sender";
      await finishSlot(shipment.id, party.role, { status: "skipped", error: outcome.detail });
      continue;
    }

    try {
      const wantsInvoice = hasInvoice && (party.role === "sender" || invoiceToReceiver());

      // Template: the invoice one when this recipient gets the invoice, else the no-invoice one.
      // A DOCUMENT-header template can never be sent without a document.
      const invoiceTemplate = rule?.templateName?.trim() || "";
      const plainTemplate = noInvoiceRule?.templateName?.trim() || "";
      const incomingTemplate = incomingRule?.templateName?.trim() || "";
      // Receiver gets "a parcel from <sender> is on its way" unless they are also sent the invoice.
      const incoming = party.role === "receiver" && !wantsInvoice;
      let templateName = "";
      let languageCode = "en";
      if (incoming && incomingTemplate) {
        templateName = incomingTemplate;
        languageCode = incomingRule?.languageCode || "en";
      } else if (wantsInvoice && invoiceTemplate) {
        templateName = invoiceTemplate;
        languageCode = rule?.languageCode || "en";
      } else if (plainTemplate) {
        templateName = plainTemplate;
        languageCode = noInvoiceRule?.languageCode || "en";
      } else if (invoiceTemplate && !isDocumentTemplate(invoiceTemplate, rule?.languageCode)) {
        templateName = invoiceTemplate;
        languageCode = rule?.languageCode || "en";
      }
      const meta = templateMeta(templateName, languageCode);
      const documentHeader = Boolean(meta && (meta.headerFormat || "").toUpperCase() === "DOCUMENT");
      // The PDF itself is only uploaded for DOCUMENT-header templates; otherwise the invoice is a link.
      const inv = wantsInvoice && documentHeader ? await getInvoice() : null;
      const attachInDocumentHeader = Boolean(inv);
      const hasTrackButton = Boolean(meta && meta.buttonParamCount > 0);

      const messageValues: MessageValues = {
        ...values,
        name: party.name,
        invoiceUrl: wantsInvoice ? invoiceUrl : null,
      };
      const usesIncomingTemplate = incoming && templateName !== "" && templateName === incomingTemplate;
      const text = incoming
        ? buildIncomingText({ name: party.name, fromName, bookingNumber: values.bookingNumber, trackUrl: values.trackUrl })
        : buildText(messageValues, attachInDocumentHeader);
      outcome.text = text;
      outcome.invoice = inv ? inv.filename : messageValues.invoiceUrl;
      outcome.template = templateName || null;

      if (dryRunReason || !config) {
        outcome.status = "dry_run";
        outcome.detail = dryRunReason || "not configured";
        outcome.invoicePath = inv?.dryRunPath;
        console.info(
          `[WhatsApp shipment_booked][dry-run] ${shipment.bookingNumber} → ${party.role} ${party.phone} (${outcome.detail})` +
            (templateName ? ` template=${templateName}` : " text") +
            (inv ? ` invoice=${inv.dryRunPath}` : " no-invoice") +
            `\n${text}`,
        );
        await finishSlot(shipment.id, party.role, {
          status: "dry_run",
          templateName: templateName || null,
          error: outcome.detail,
        });
        continue;
      }

      // Meta accepts plain text (returns a message ID) but only delivers it inside a 24-hour
      // window after the customer last messaged us — otherwise it is dropped later (#131047)
      // and the row would wrongly read "Sent". Business-initiated messages need a template.
      if (!templateName && process.env.WHATSAPP_ALLOW_TEXT_FALLBACK !== "1") {
        const ruleLabel = incoming
          ? "Parcel on its way (receiver)"
          : wantsInvoice
            ? "Shipment Booked + invoice (sender)"
            : "Shipment Booked — no invoice";
        outcome.status = "failed";
        outcome.detail = `No approved WhatsApp template set for "${ruleLabel}" — choose one in Settings → WhatsApp, then press Send.`;
        await finishSlot(shipment.id, party.role, { status: "failed", templateName: null, error: outcome.detail });
        console.warn(`[WhatsApp shipment_booked] ${shipment.bookingNumber} → ${party.role}: ${outcome.detail}`);
        continue;
      }

      const to = party.phone.replace(/^\+/, "");
      let messageId: string;
      if (templateName) {
        // A receiver template without a Track button only carries tracking as a 4th body variable.
        const params = usesIncomingTemplate
          ? [
              party.name,
              fromName,
              shipment.bookingNumber,
              ...(!hasTrackButton && (meta?.bodyParamCount ?? 0) >= 4 ? [values.trackUrl] : []),
            ]
          : bodyParams(messageValues, hasTrackButton, meta?.bodyParamCount);
        const count = meta?.bodyParamCount ?? params.length;
        let components =
          buildAutomationTemplateComponents(settings, meta, templateName, {
            bodyParams: params.slice(0, count),
            buttonParams: meta && meta.buttonParamCount > 0 ? [shipment.bookingNumber] : undefined,
          }) || [];
        if (meta && (meta.headerFormat || "").toUpperCase() === "DOCUMENT") {
          components = components.filter((c) => c.type !== "header");
          if (attachInDocumentHeader && inv?.mediaId) {
            components.unshift({
              type: "header",
              parameters: [{ type: "document", document: { id: inv.mediaId, filename: inv.filename } }],
            });
          }
        }
        ({ messageId } = await sendWhatsAppTemplateMessage(config, {
          to,
          templateName,
          languageCode: meta?.language || languageCode,
          components,
        }));
      } else {
        ({ messageId } = await sendWhatsAppTextMessage(config, { to, text }));
      }
      outcome.status = "sent";
      outcome.messageId = messageId;
      await finishSlot(shipment.id, party.role, {
        status: "sent",
        messageId,
        templateName: templateName || null,
        error: null,
      });
      console.info(
        `[WhatsApp shipment_booked] ${shipment.bookingNumber} → ${party.role} ${party.phone} sent (${messageId})` +
          (inv ? ` with ${inv.filename}` : ""),
      );
    } catch (error) {
      const metaErr = formatMetaGraphError(error);
      outcome.status = "failed";
      outcome.detail = `${metaErr.message}${metaErr.code ? ` (#${metaErr.code})` : ""}`;
      await finishSlot(shipment.id, party.role, { status: "failed", error: outcome.detail });
      console.error(
        `[WhatsApp shipment_booked] ${shipment.bookingNumber} → ${party.role} ${party.phone} failed`,
        metaErr,
      );
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Background triggers
// ---------------------------------------------------------------------------

function runInBackground(shipmentId: string, trigger: string): void {
  setImmediate(() => {
    notifyShipmentCreatedWhatsApp(shipmentId, { trigger, roles: autoRoles() }).catch((error) => {
      console.error(`[WhatsApp shipment_booked] ${shipmentId} (${trigger}) failed`, error);
    });
  });
}

/**
 * Call when a shipment row is first inserted. Sends now when the courier booking is confirmed
 * (AWB known); otherwise waits for queueShipmentAwbWhatsApp and sends anyway after AWB_WAIT_MS.
 */
export function queueShipmentCreatedWhatsApp(shipment: Shipment, trigger: string): void {
  if (shipment.isDemo) return;
  if (partnerAwb(shipment) || AWB_WAIT_MS === 0) {
    runInBackground(shipment.id, trigger);
    return;
  }
  const timer = setTimeout(() => runInBackground(shipment.id, `${trigger}:no_awb`), AWB_WAIT_MS);
  timer.unref?.();
}

/** Call when a shipment's partner AWB is first assigned. A no-op if already notified. */
export function queueShipmentAwbWhatsApp(shipment: Shipment, trigger = "awb_assigned"): void {
  if (shipment.isDemo) return;
  runInBackground(shipment.id, trigger);
}

let hooksRegistered = false;

/** Hooks the notifier into storage.createShipment so every creation path is covered. */
export function registerShipmentWhatsAppHooks(): void {
  if (hooksRegistered) return;
  hooksRegistered = true;
  void ensureShipmentWhatsappTable().catch((error) => {
    console.error("[WhatsApp shipment_booked] Could not create notification table", error);
  });
  storage.onShipmentCreated((shipment) => {
    const trigger = shipment.importSource && shipment.importSource !== "hub"
      ? `partner_import:${shipment.importSource}`
      : "created";
    queueShipmentCreatedWhatsApp(shipment, trigger);
  });
}
