import type { Customer, Invoice, InvoiceBillTo, InvoiceItem, Office } from "@shared/schema";
import { getAuthHeaders } from "@/lib/queryClient";

/** JSON shapes from /api/consolidated-invoices (dates arrive as strings). */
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

export type CandidatesResponse = {
  customer: Customer;
  shipments: CandidateShipment[];
  phoneMatching: boolean;
};

export type ConsolidatedInvoiceSummary = Invoice & { itemCount: number };

export type ConsolidatedInvoiceDetail = {
  invoice: Invoice;
  items: InvoiceItem[];
  office: Office;
  billTo: InvoiceBillTo;
  shareUrl: string;
  emailConfigured: boolean;
};

export function formatInr(amount: string | number | null | undefined, fractionDigits = 2) {
  const n = typeof amount === "number" ? amount : parseFloat(String(amount ?? "0"));
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(Number.isFinite(n) ? n : 0);
}

export function formatShortDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function periodLabel(start: string | Date | null | undefined, end: string | Date | null | undefined) {
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function whatsAppPhone(phone?: string | null) {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.length === 10 ? `91${digits}` : digits;
}

export function consolidatedShareText(detail: ConsolidatedInvoiceDetail) {
  const { invoice, billTo, items, office, shareUrl } = detail;
  return [
    `Hello ${billTo.name},`,
    "",
    `Your invoice *${invoice.invoiceNumber}* from ${office.name} is ready.`,
    `Period: ${periodLabel(invoice.periodStart, invoice.periodEnd)}`,
    `Shipments: ${items.length}`,
    `Total: *${formatInr(invoice.totalAmount)}*`,
    "",
    `View / download: ${shareUrl}`,
  ].join("\n");
}

/** Download the server-built PDF (same file the share link opens). */
export async function downloadConsolidatedInvoicePdf(invoiceId: string, filename: string) {
  const res = await fetch(`/api/consolidated-invoices/${invoiceId}/pdf?download=1`, {
    headers: await getAuthHeaders(),
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Could not build the PDF (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
