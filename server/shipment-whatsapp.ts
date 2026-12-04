/**
 * "Shipment booked" WhatsApp message to the sender and the receiver of a shipment.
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
import { eq, sql } from "drizzle-orm";
import {
  offices,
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
 * button carries tracking); older templates without a button use {{3}} for the tracking link.
 */
function bodyParams(v: MessageValues, hasTrackButton: boolean): string[] {
  const third = hasTrackButton ? v.invoiceUrl || v.trackUrl : v.trackUrl;
  return [v.name, v.bookingNumber, third];
}

/** The invoice (with prices) goes to the sender only; set WHATSAPP_INVOICE_TO_RECEIVER=1 to also attach it for the receiver. */
function invoiceToReceiver(): boolean {
  return process.env.WHATSAPP_INVOICE_TO_RECEIVER === "1";
}

type Invoice = { bytes: Buffer; filename: string; mediaId?: string; dryRunPath?: string };

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export async function notifyShipmentCreatedWhatsApp(
  shipmentId: string,
  options: { trigger: string; force?: boolean; dryRun?: boolean; ignoreAge?: boolean },
): Promise<ShipmentWhatsAppResult> {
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
  const config = configForMessaging(settings);

  let dryRunReason: string | null = null;
  if (options.dryRun) dryRunReason = "dry run requested";
  else if (process.env.WHATSAPP_NOTIFY_DRY_RUN === "1") dryRunReason = "WHATSAPP_NOTIFY_DRY_RUN=1";
  else if (!settings.enabled) dryRunReason = "WhatsApp is turned off for this office";
  else if (!config) dryRunReason = "WhatsApp Phone Number ID / access token not set for this office";

  if (!dryRunReason && rule && !rule.enabled && !options.force) {
    result.reason = "Shipment Booked automation is turned off in WhatsApp settings";
    return result;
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

  const senderPhone = normalizePhoneE164(shipment.senderPhone);
  const receiverPhone = normalizePhoneE164(shipment.receiverPhone);
  const parties: Array<{ role: RecipientRole; name: string; phone: string | null; rawPhone: string }> = [
    { role: "sender", name: shipment.senderName?.trim() || "Customer", phone: senderPhone, rawPhone: shipment.senderPhone || "" },
    { role: "receiver", name: shipment.receiverName?.trim() || "Customer", phone: receiverPhone, rawPhone: shipment.receiverPhone || "" },
  ];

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
      outcome.detail = party.rawPhone ? `invalid phone "${party.rawPhone}"` : "no phone";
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
      let templateName = "";
      let languageCode = "en";
      if (wantsInvoice && invoiceTemplate) {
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
      const text = buildText(messageValues, attachInDocumentHeader);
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

      const to = party.phone.replace(/^\+/, "");
      let messageId: string;
      if (templateName) {
        const params = bodyParams(messageValues, hasTrackButton);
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
    notifyShipmentCreatedWhatsApp(shipmentId, { trigger }).catch((error) => {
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
