/**
 * Enquiry follow-up after the sales call: staff update the details the customer
 * gave on the phone, then send a WhatsApp confirmation of what was agreed.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { bookingRequests, offices, type BookingRequest } from "@shared/schema";
import {
  buildAutomationTemplateComponents,
  enrichTemplateForSend,
  getTemplateDefinition,
  mergeWhatsAppSettings,
} from "@shared/whatsapp";
import { db } from "./db";
import {
  configForMessaging,
  formatMetaGraphError,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
} from "./integrations/whatsapp";

const RULE_KEY = "enquiry_confirmation";

const optText = (max: number) => z.string().trim().max(max).nullable().optional();
const optNum = z
  .union([z.number(), z.string()])
  .nullable()
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : null;
  });

export const enquiryDetailsSchema = z.object({
  status: z.enum(["pending", "reviewed", "approved", "rejected"]).optional(),
  staffNotes: optText(5000),
  senderName: z.string().trim().min(1).max(255).optional(),
  senderPhone: z.string().trim().min(1).max(20).optional(),
  senderEmail: optText(255),
  senderAddress: z.string().trim().max(1000).optional(),
  senderCity: optText(100),
  senderState: optText(100),
  senderPincode: optText(20),
  receiverName: z.string().trim().max(255).optional(),
  receiverPhone: z.string().trim().max(20).optional(),
  receiverAddress: z.string().trim().max(1000).optional(),
  receiverCity: optText(100),
  receiverState: optText(100),
  receiverPincode: optText(20),
  shipmentType: z.enum(["domestic", "international"]).optional(),
  destinationCountry: optText(100),
  serviceType: optText(20),
  weight: optNum,
  numberOfPieces: z.coerce.number().int().min(1).max(10000).nullable().optional(),
  contentDescription: optText(2000),
  declaredValue: optNum,
  agreedPrice: optNum,
  neededBy: optText(60),
});

export type EnquiryDetailsInput = z.infer<typeof enquiryDetailsSchema>;

export async function updateEnquiryDetails(
  request: BookingRequest,
  input: EnquiryDetailsInput,
): Promise<BookingRequest> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) patch[key] = value;
  }
  if (patch.receiverName === "") patch.receiverName = "To be confirmed";
  if (patch.shipmentType === "domestic") patch.destinationCountry = null;
  if (patch.status && patch.status !== request.status) patch.reviewedAt = new Date();
  if (request.status === "converted") delete patch.status;
  if (!Object.keys(patch).length) return request;
  const [updated] = await db
    .update(bookingRequests)
    .set(patch)
    .where(and(eq(bookingRequests.id, request.id), eq(bookingRequests.officeId, request.officeId)))
    .returning();
  return updated;
}

/* ------------------------------------------------------------------ */

const inr = (v: string | null | undefined) => {
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) && n > 0 ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "";
};

export function confirmationValues(r: BookingRequest) {
  const international = r.shipmentType === "international";
  const service = international
    ? "International courier"
    : `Domestic courier${r.serviceType === "express" ? " (Express)" : ""}`;
  const w = r.weight != null && Number(r.weight) > 0 ? `${Number(r.weight)} kg` : "";
  const pcs = r.numberOfPieces && r.numberOfPieces > 1 ? `${r.numberOfPieces} pieces` : "";
  const weight = [w && `approx. ${w}`, pcs].filter(Boolean).join(", ") || "To be confirmed";
  const from = [r.senderCity, r.senderPincode].filter(Boolean).join(" ") || r.senderAddress || "To be confirmed";
  const to = international
    ? [r.receiverCity, r.destinationCountry].filter(Boolean).join(", ") || "To be confirmed"
    : [r.receiverCity, r.receiverPincode].filter(Boolean).join(" ") || "To be confirmed";
  return {
    name: r.senderName && r.senderName !== "Meta lead" && r.senderName !== "Sheet lead" ? r.senderName : "there",
    service,
    weight,
    from,
    to,
    price: inr(r.agreedPrice) || "As discussed",
    reference: r.xgooOrderId || r.requestNumber,
    neededBy: r.neededBy || "",
    contents: r.contentDescription || "",
  };
}

export function confirmationText(r: BookingRequest): string {
  const v = confirmationValues(r);
  return [
    `Hello ${v.name}, welcome to XGoo Courier Services! 👋`,
    "",
    "Thank you for speaking with us. Please confirm the details we discussed on the call:",
    "",
    `📦 Service: ${v.service}`,
    `⚖️ Weight: ${v.weight}`,
    v.contents ? `📝 Contents: ${v.contents}` : null,
    `📍 Pickup from: ${v.from}`,
    `🎯 Deliver to: ${v.to}`,
    `💰 Agreed price: ${v.price}`,
    v.neededBy ? `🗓️ Needed by: ${v.neededBy}` : null,
    `🔖 Reference: ${v.reference}`,
    "",
    "Reply *YES* to confirm and we'll schedule your pickup. If anything needs changing, just reply here.",
    "",
    "— Team XGoo",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

function waDigits(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `91${d}` : d;
}

export function confirmationWaLink(r: BookingRequest): string | null {
  const to = waDigits(r.senderPhone || "");
  if (to.length < 10) return null;
  return `https://wa.me/${to}?text=${encodeURIComponent(confirmationText(r))}`;
}

export type ConfirmationResult = {
  sent: boolean;
  via: "template" | "text" | null;
  error: string | null;
  text: string;
  waLink: string | null;
  request: BookingRequest;
};

export async function sendEnquiryConfirmation(r: BookingRequest): Promise<ConfirmationResult> {
  const text = confirmationText(r);
  const waLink = confirmationWaLink(r);
  const to = waDigits(r.senderPhone || "");
  const finish = async (sent: boolean, via: ConfirmationResult["via"], error: string | null) => {
    const [updated] = await db
      .update(bookingRequests)
      .set({
        confirmationStatus: sent ? "sent" : "failed",
        confirmationSentAt: sent ? new Date() : r.confirmationSentAt,
        confirmationError: error,
        ...(sent && r.status === "pending" ? { status: "reviewed", reviewedAt: new Date() } : {}),
      })
      .where(eq(bookingRequests.id, r.id))
      .returning();
    return { sent, via, error, text, waLink, request: updated || r };
  };

  if (to.length < 10) return finish(false, null, "This enquiry has no valid WhatsApp number.");

  const [office] = await db.select().from(offices).where(eq(offices.id, r.officeId)).limit(1);
  const settings = mergeWhatsAppSettings((office as { whatsappSettings?: unknown } | undefined)?.whatsappSettings);
  const config = configForMessaging(settings);
  if (!settings.enabled || !config) {
    return finish(false, null, "WhatsApp Business isn't set up — use Open in WhatsApp instead.");
  }

  const rule = settings.automation[RULE_KEY];
  const templateName = rule?.templateName?.trim() || "";
  try {
    if (templateName) {
      const meta = enrichTemplateForSend(
        getTemplateDefinition(settings.templates, templateName, rule?.languageCode),
        templateName,
        settings,
      );
      const v = confirmationValues(r);
      const params = [v.name, v.service, v.weight, v.from, v.to, v.price, v.reference];
      const count = meta?.bodyParamCount ?? params.length;
      const components =
        buildAutomationTemplateComponents(settings, meta, templateName, {
          bodyParams: params.slice(0, count),
          buttonParams: meta && meta.buttonParamCount > 0 ? [v.reference] : undefined,
        }) || [];
      await sendWhatsAppTemplateMessage(config, {
        to,
        templateName,
        languageCode: meta?.language || rule?.languageCode || "en",
        components,
      });
      return finish(true, "template", null);
    }
    // No approved template: free-form text only reaches customers who messaged us in the last 24 hours.
    await sendWhatsAppTextMessage(config, { to, text });
    return finish(true, "text", null);
  } catch (error) {
    const metaErr = formatMetaGraphError(error);
    const windowClosed = metaErr.code === 131047 || /re-?engagement|24.?hour/i.test(metaErr.message || "");
    const message = windowClosed || !templateName
      ? `${metaErr.message}${metaErr.code ? ` (#${metaErr.code})` : ""}. The customer hasn't messaged XGoo in the last 24 hours, so WhatsApp needs an approved template — set "Enquiry confirmation (after call)" in Settings → WhatsApp Business, or use Open in WhatsApp.`
      : `${metaErr.message}${metaErr.code ? ` (#${metaErr.code})` : ""}`;
    return finish(false, null, message);
  }
}

/** Customer replied YES on WhatsApp → mark the latest sent confirmation as confirmed. */
export async function markEnquiryConfirmedByReply(officeId: string, fromPhone: string, text: string): Promise<boolean> {
  // Typed replies ("yes", "ok", "haan") and the template's quick-reply button ("Yes, confirm").
  const reply = text.replace(/[^a-zA-Z\u0900-\u097F\s]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (!/^(yes|yes confirm|yes confirmed|yes please|confirm|confirmed|ok|okay|haan|ha|yes i confirm)$/.test(reply)) return false;
  const last10 = fromPhone.replace(/\D/g, "").slice(-10);
  if (last10.length < 10) return false;
  const rows = await db
    .select()
    .from(bookingRequests)
    .where(and(eq(bookingRequests.officeId, officeId), eq(bookingRequests.confirmationStatus, "sent")));
  const since = Date.now() - 14 * 86400_000;
  const match = rows
    .filter((r) => (r.senderPhone || "").replace(/\D/g, "").slice(-10) === last10)
    .filter((r) => r.confirmationSentAt && new Date(r.confirmationSentAt).getTime() > since)
    .sort((a, b) => new Date(b.confirmationSentAt!).getTime() - new Date(a.confirmationSentAt!).getTime())[0];
  if (!match) return false;
  await db
    .update(bookingRequests)
    .set({
      confirmationStatus: "confirmed",
      ...(["pending", "reviewed"].includes(match.status) ? { status: "approved", reviewedAt: new Date() } : {}),
    })
    .where(eq(bookingRequests.id, match.id));
  return true;
}
