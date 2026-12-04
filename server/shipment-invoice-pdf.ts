/**
 * Server-side XGoo invoice PDF for one shipment (attached to the "shipment booked" WhatsApp).
 * Mirrors the Hub invoice (client/src/components/documents/XgooShippingDocument.tsx) using the
 * office's document settings, but shows only the XGoo booking ID — never the partner AWB.
 */
import fs from "fs";
import path from "path";
import { jsPDF } from "jspdf";
import type { Office, Shipment } from "@shared/schema";
import { mergeDocumentSettings, parseShipmentPackages } from "@shared/document-template";

type Party = { name: string; lines: string[] };
type PackageRow = { content: string; dimensions: string; weight: number; count: number; declared: number };

const toN = (v: unknown): number => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const money = (n: number): string =>
  `${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}/-`;

const docDate = (value: Date | string | null | undefined): string => {
  const d = value ? new Date(value) : new Date();
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
};

function party(name: string, address: string | null | undefined, city?: string | null, state?: string | null, pin?: string | null): Party {
  const loc = [city, state, pin].filter(Boolean).join(" - ");
  return { name: name || "—", lines: [address || "", loc].filter((l) => l.trim()) };
}

export function shipmentInvoiceTotals(shipment: Shipment, gstRate: number) {
  const subtotal = toN(shipment.baseAmount) + toN(shipment.additionalCharges);
  const storedTotal = toN(shipment.totalAmount);
  // Use stored GST; otherwise the gap between total and subtotal; only compute GST when there
  // is no stored total — so Amount + GST always equals Total.
  const gstAmount =
    toN(shipment.gstAmount) ||
    (storedTotal > 0 ? Math.max(0, Math.round((storedTotal - subtotal) * 100) / 100) : Math.round(subtotal * gstRate) / 100);
  const totalAmount = storedTotal || subtotal + gstAmount;
  return { subtotal: totalAmount - gstAmount, gstAmount, totalAmount };
}

/** Partner-pull descriptions can carry "Vendor AWB …" / "Service …" — never show those to customers. */
function customerSafeContent(value?: string | null): string {
  return (value || "")
    .split("·")
    .map((part) => part.trim())
    .filter((part) => part && !/(^|[^a-z])(awb|forwarding|waybill)([^a-z]|$)|^service([^a-z]|$)/i.test(part))
    .join(" · ");
}

/** True when there is a real amount to invoice (pulled shipments often have no freight). */
export function shipmentHasInvoice(shipment: Shipment): boolean {
  return toN(shipment.totalAmount) > 0 || toN(shipment.baseAmount) > 0;
}

function packageRows(shipment: Shipment): PackageRow[] {
  const packages = parseShipmentPackages((shipment as Shipment & { packages?: unknown }).packages);
  if (packages.length > 0) {
    return packages.map((p) => ({
      content: customerSafeContent(p.contentDescription),
      dimensions: p.length && p.width && p.height ? `${p.length}x${p.width}x${p.height} CMS` : "",
      weight: toN(p.weight),
      count: Math.max(1, parseInt(String(p.numberOfPieces ?? "1"), 10) || 1),
      declared: toN(p.declaredValue),
    }));
  }
  return [
    {
      content: customerSafeContent(shipment.contentDescription),
      dimensions:
        shipment.length && shipment.width && shipment.height
          ? `${shipment.length}x${shipment.width}x${shipment.height} CMS`
          : "",
      weight: toN(shipment.weight),
      count: shipment.numberOfPieces || 1,
      declared: toN(shipment.declaredValue),
    },
  ];
}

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

export function invoiceFileName(shipment: Pick<Shipment, "bookingNumber">): string {
  return `XGoo-Invoice-${shipment.bookingNumber}.pdf`;
}

export function buildShipmentInvoicePdf(shipment: Shipment, office: Office): Buffer {
  const settings = mergeDocumentSettings((office as Office & { documentSettings?: unknown }).documentSettings);
  const { subtotal, gstAmount, totalAmount } = shipmentInvoiceTotals(shipment, settings.gstRate);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const L = 12;
  const R = 198;
  const W = R - L;
  let y = 12;

  const text = (value: string, x: number, yy: number, opts?: { bold?: boolean; size?: number; align?: "left" | "right" | "center"; color?: string }) => {
    doc.setFont("helvetica", opts?.bold ? "bold" : "normal");
    doc.setFontSize(opts?.size ?? 9);
    doc.setTextColor(opts?.color || "#000000");
    doc.text(value, x, yy, { align: opts?.align || "left" });
  };

  // Outer border
  doc.setDrawColor(0);
  doc.setLineWidth(0.5);

  // Title row
  const logo = xgooLogo();
  if (logo) {
    try {
      doc.addImage(logo, "PNG", L + 2, y, 14, 14);
    } catch {
      /* logo is optional */
    }
  }
  text(settings.invoiceTitle, L + 19, y + 7, { bold: true, size: 18, color: settings.brandColor || "#FF4907" });
  text(office.name, L + 19, y + 12, { size: 8, color: "#555555" });
  text("Booking ID", 140, y + 5, { bold: true });
  text(shipment.bookingNumber, R - 2, y + 5, { bold: true, align: "right" });
  text("Date", 140, y + 11, { bold: true });
  text(docDate(shipment.bookedAt || shipment.createdAt), R - 2, y + 11, { align: "right" });
  y += 18;
  doc.line(L, y, R, y);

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
    y += 4.5;
    for (const wrapped of doc.splitTextToSize(line, W - 10) as string[]) {
      text(wrapped, 105, y, { size: 8, align: "center" });
    }
  }
  y += 4;
  doc.line(L, y, R, y);

  // Consigner / consignee
  const consigner = party(shipment.senderName, shipment.senderAddress, shipment.senderCity, shipment.senderState, shipment.senderPincode);
  const consignee = party(shipment.receiverName, shipment.receiverAddress, shipment.receiverCity, shipment.receiverState, shipment.receiverPincode);
  y += 4;
  const half = W / 2;
  doc.setFillColor(240, 240, 240);
  doc.rect(L, y, W, 7, "F");
  doc.rect(L, y, W, 7);
  text("Consigner Details", L + 2, y + 5, { bold: true });
  text("Consignee Details", L + half + 2, y + 5, { bold: true });
  const partyLines = (p: Party) => [
    ...(doc.splitTextToSize(p.name.toUpperCase(), half - 4) as string[]),
    ...p.lines.flatMap((l) => doc.splitTextToSize(l.toUpperCase(), half - 4) as string[]),
  ];
  const leftLines = partyLines(consigner);
  const rightLines = partyLines(consignee);
  const boxH = Math.max(leftLines.length, rightLines.length) * 4 + 6;
  doc.rect(L, y + 7, half, boxH);
  doc.rect(L + half, y + 7, half, boxH);
  leftLines.forEach((l, i) => text(l, L + 2, y + 12 + i * 4, { bold: i === 0, size: i === 0 ? 9 : 8 }));
  rightLines.forEach((l, i) => text(l, L + half + 2, y + 12 + i * 4, { bold: i === 0, size: i === 0 ? 9 : 8 }));
  y += 7 + boxH + 4;

  // Package details
  const rows = packageRows(shipment);
  const showDeclared = rows.some((r) => r.declared > 0);
  const cols = showDeclared ? [L, L + 8, L + 92, L + 140, L + 162] : [L, L + 8, L + 110, L + 162];
  doc.setFillColor(240, 240, 240);
  doc.rect(L, y, W, 7, "F");
  doc.rect(L, y, W, 7);
  text("Package Details", L + 2, y + 5, { bold: true });
  y += 7;
  const header = showDeclared
    ? ["#", "Contents", "Dimensions (CMS)", "Weight (Kg)", "Declared Value"]
    : ["#", "Contents", "Dimensions (CMS)", "Weight (Kg)"];
  doc.rect(L, y, W, 7);
  header.forEach((h, i) => text(h, cols[i] + 2, y + 5, { size: 8 }));
  y += 7;
  rows.forEach((r, i) => {
    const content = `${r.content || "—"}${r.count > 1 ? ` (${r.count} pcs)` : ""}`;
    const contentLines = doc.splitTextToSize(content, cols[2] - cols[1] - 4) as string[];
    const h = Math.max(1, contentLines.length) * 4 + 3;
    doc.rect(L, y, W, h);
    text(String(i + 1), cols[0] + 2, y + 5, { size: 8 });
    contentLines.forEach((l, j) => text(l, cols[1] + 2, y + 5 + j * 4, { size: 8 }));
    text(r.dimensions || "—", cols[2] + 2, y + 5, { size: 8 });
    text(r.weight ? r.weight.toFixed(2) : "—", cols[3] + 2, y + 5, { size: 8 });
    if (showDeclared) text(r.declared ? money(r.declared) : "—", cols[4] + 2, y + 5, { size: 8 });
    y += h;
  });
  y += 4;

  // Terms
  const terms = [
    ...(doc.splitTextToSize(settings.termsAndConditions, W - 4) as string[]),
    ...(doc.splitTextToSize(settings.contactNotice, W - 4) as string[]),
  ];
  const termsH = terms.length * 3.6 + 12;
  doc.rect(L, y, W, termsH);
  text("Terms & Conditions:", L + 2, y + 5, { bold: true, size: 8 });
  terms.forEach((l, i) => text(l, L + 2, y + 9 + i * 3.6, { size: 7.5, color: "#333333" }));
  y += termsH + 4;

  // Totals
  const tx = R - 70;
  const totals: Array<[string, string, boolean]> = [
    ["Amount", money(subtotal), false],
    [`GST${settings.gstRate}%`, money(gstAmount), false],
    ["Total Amount", money(totalAmount), true],
  ];
  totals.forEach(([label, value, bold]) => {
    doc.rect(tx, y, 70, 7);
    doc.line(tx + 40, y, tx + 40, y + 7);
    text(label, tx + 2, y + 5, { bold });
    text(value, R - 2, y + 5, { bold: true, align: "right", size: bold ? 10 : 9 });
    y += 7;
  });
  y += 6;

  // Footer
  doc.line(L, y, R, y);
  text(`Email: ${settings.contactEmail}`, L, y + 5, { size: 8 });
  text(`Website: ${settings.website}`, R, y + 5, { size: 8, align: "right" });
  if (settings.footerNote) text(settings.footerNote, 105, y + 10, { size: 7.5, align: "center", color: "#555555" });

  doc.setLineWidth(0.6);
  doc.rect(L - 3, 9, W + 6, Math.min(285, y + 14) - 9);

  return Buffer.from(doc.output("arraybuffer"));
}
