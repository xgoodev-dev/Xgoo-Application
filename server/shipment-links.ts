/**
 * Customer-facing shipment links sent on WhatsApp:
 *
 *   /t/<booking ID>        Track shipment button. Redirects to the best tracking place
 *                          (today: the website tracking page, which opens the XGoo Go app
 *                          when installed and shows web tracking otherwise). The URL in the
 *                          approved Meta template never changes; only trackDestination() does.
 *   /i/<booking ID>.<sig>  View / download that shipment's XGoo invoice PDF. Signed so nobody
 *                          can open another customer's invoice by guessing a booking ID.
 *                          Consolidated invoices use the same link with their XGCI-… number.
 *
 * Both also answer under /api/... (Vercel only routes /api/* to the server unless
 * vercel.json rewrites /t and /i too — it does).
 */
import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { offices, shipments, type Shipment } from "@shared/schema";
import { websiteTrackPath } from "@shared/track-links";
import { db } from "./db";
import { buildShipmentInvoicePdf, invoiceFileName } from "./shipment-invoice-pdf";

function linkSecret(): string {
  const configured = process.env.SHIPMENT_LINK_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (configured) return configured;
  // Stable per deployment without a new env var; never exposed.
  return crypto
    .createHash("sha256")
    .update(`xgoo-shipment-links:${process.env.DATABASE_URL || ""}`)
    .digest("hex");
}

function sign(value: string): string {
  return crypto
    .createHmac("sha256", linkSecret())
    .update(value.trim().toUpperCase())
    .digest("base64url")
    .slice(0, 16);
}

export function invoiceLinkToken(bookingNumber: string): string {
  return `${bookingNumber.trim().toUpperCase()}.${sign(bookingNumber)}`;
}

function verifyInvoiceToken(token: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const bookingNumber = token.slice(0, dot).trim().toUpperCase();
  const sig = token.slice(dot + 1).replace(/\.pdf$/i, "");
  const expected = sign(bookingNumber);
  if (sig.length !== expected.length) return null;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? bookingNumber : null;
}

export function shipmentInvoiceUrl(origin: string, bookingNumber: string): string {
  return `${origin.replace(/\/$/, "")}/i/${encodeURIComponent(invoiceLinkToken(bookingNumber))}`;
}

export function shipmentTrackShortUrl(origin: string, bookingNumber: string): string {
  return `${origin.replace(/\/$/, "")}/t/${encodeURIComponent(bookingNumber.trim())}`;
}

async function shipmentByBookingNumber(bookingNumber: string): Promise<Shipment | undefined> {
  const [row] = await db
    .select()
    .from(shipments)
    .where(eq(shipments.bookingNumber, bookingNumber))
    .limit(1);
  return row;
}

/** Where the Track shipment button lands. One place to change routing later. */
function trackDestination(ref: string): string {
  return `${websiteTrackPath(ref)}?from=whatsapp`;
}

export function registerShipmentLinkRoutes(app: Express): void {
  const track = (req: Request, res: Response) => {
    const ref = decodeURIComponent(String(req.params.ref || "")).trim();
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, trackDestination(ref));
  };
  app.get("/t/:ref", track);
  app.get("/api/t/:ref", track);

  const invoice = async (req: Request, res: Response) => {
    try {
      const bookingNumber = verifyInvoiceToken(decodeURIComponent(String(req.params.token || "")));
      if (!bookingNumber) return res.status(404).send("Invoice link is not valid.");
      // Consolidated invoices (XGCI-…) share the same signed link format.
      if (bookingNumber.startsWith("XGCI-")) {
        const ci = await import("./consolidated-invoices");
        const detail = await ci.getConsolidatedInvoiceByNumber(bookingNumber);
        if (!detail) return res.status(404).send("Invoice not found.");
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `${req.query.download ? "attachment" : "inline"}; filename="${ci.consolidatedInvoiceFileName(detail.invoice)}"`,
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Robots-Tag", "noindex");
        return res.send(ci.buildConsolidatedInvoicePdf(detail));
      }
      const shipment = await shipmentByBookingNumber(bookingNumber);
      if (!shipment) return res.status(404).send("Invoice not found.");
      const [office] = await db.select().from(offices).where(eq(offices.id, shipment.officeId)).limit(1);
      if (!office) return res.status(404).send("Invoice not found.");
      const pdf = buildShipmentInvoicePdf(shipment, office);
      const filename = invoiceFileName(shipment);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${req.query.download ? "attachment" : "inline"}; filename="${filename}"`,
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Robots-Tag", "noindex");
      res.send(pdf);
    } catch (error) {
      console.error("[invoice link] failed", error);
      res.status(500).send("Could not open the invoice. Please try again.");
    }
  };
  app.get("/i/:token", invoice);
  app.get("/api/public/invoice/:token", invoice);
}
