import type { Office } from "@shared/schema";
import type { DocumentSettings } from "@shared/document-template";
import { formatDocDate, officeHeaderLines } from "@/lib/document-utils";
import type { ConsolidatedInvoiceDetail } from "@/lib/consolidated-invoice";
import { InvoiceChargeControls, InvoiceSupplyTypeControls } from "@/components/documents/InvoiceChargeControls";
import {
  computeInvoiceCharges,
  fuelLabel,
  gstLabel,
  invoiceChargesFromRow,
  normalizeInvoiceCharges,
  supplyTypeNote,
  rescaleLineGst,
  type InvoiceChargeSettings,
} from "@shared/invoice-charges";
import xgooLogo from "@assets/XGoo-Logo-Build_20251130_080529_0001_1770959369961.png";

const toN = (v: unknown) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};
const money = (v: unknown) =>
  toN(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Printable consolidated invoice in the same style as XgooShippingDocument (one line per shipment).
 * Customers only see the XGoo booking ID, never the partner AWB.
 */
export type ConsolidatedInvoiceEditor = {
  charges: InvoiceChargeSettings;
  onChargesChange: (next: InvoiceChargeSettings) => void;
  /** Edited freight amount per line id, as typed. */
  lineAmounts: Record<string, string>;
  onLineAmountChange: (id: string, value: string) => void;
};

const editInput =
  "w-24 rounded border border-orange-300 bg-orange-50/60 px-1.5 py-0.5 text-right text-xs tabular-nums outline-none focus:border-[#FF4907] focus:ring-1 focus:ring-[#FF4907] print:border-0 print:bg-transparent";

export function ConsolidatedInvoiceDocument({
  office,
  settings,
  detail,
  editor,
}: {
  office: Office;
  settings: DocumentSettings;
  detail: ConsolidatedInvoiceDetail;
  /** When set, line amounts, fuel and GST are editable in place and totals update live. */
  editor?: ConsolidatedInvoiceEditor;
}) {
  const { invoice, billTo } = detail;
  const charges = normalizeInvoiceCharges(editor?.charges ?? invoiceChargesFromRow(invoice, settings.gstRate));
  const sezNote = supplyTypeNote(charges);
  // Lines as they would be saved: edited amounts with line GST kept at its original ratio.
  const items = detail.items.map((item) => {
    const typed = editor?.lineAmounts[item.id];
    const original = { subtotal: toN(item.subtotal), gstAmount: toN(item.gstAmount) };
    if (typed === undefined) return { ...item, subtotalN: original.subtotal, gstN: original.gstAmount };
    const subtotalN = Math.max(0, toN(typed));
    return { ...item, subtotalN, gstN: rescaleLineGst(original, subtotalN) };
  });
  const totals = editor
    ? computeInvoiceCharges(
        items.map((i) => ({ subtotal: i.subtotalN, gstAmount: i.gstN })),
        charges,
      )
    : {
        subtotal: toN(invoice.subtotal),
        fuelAmount: toN(invoice.fuelAmount),
        gstAmount: toN(invoice.gstAmount),
        totalAmount: toN(invoice.totalAmount),
      };
  const lineTotal = (i: (typeof items)[number]) => (charges.gstMode === "lines" ? i.subtotalN + i.gstN : i.subtotalN);
  const brand = settings.brandColor || "#FF4907";
  const headerLines = officeHeaderLines(office);
  const cancelled = invoice.status === "cancelled";
  const totalWeight = items.reduce((s, i) => s + toN(i.weight), 0);

  return (
    <div
      id="xgoo-printable-document"
      className="xgoo-doc relative w-full max-w-[210mm] bg-white text-sm leading-snug text-black mx-auto"
    >
      {cancelled ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="rotate-[-18deg] border-4 border-red-600 px-6 py-2 text-5xl font-black tracking-widest text-red-600/70">
            CANCELLED
          </span>
        </div>
      ) : null}
      <div className="border-2 border-black p-3 sm:p-4 print:p-3">
        {/* Title row */}
        <div className="mb-3 flex flex-col gap-3 border-b-2 border-black pb-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            {office.logoUrl ? (
              <img src={office.logoUrl} alt={office.name} className="h-12 w-12 object-contain" />
            ) : (
              <img src={xgooLogo} alt="XGoo" className="h-12 w-12 rounded object-contain" />
            )}
            <div>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: brand }}>
                Invoice
              </h1>
              <p className="mt-0.5 text-xs text-gray-600">{office.name}</p>
            </div>
          </div>
          <table className="border-collapse text-sm">
            <tbody>
              <tr>
                <td className="pr-3 font-semibold whitespace-nowrap">Invoice No</td>
                <td className="font-mono font-bold">{invoice.invoiceNumber}</td>
              </tr>
              <tr>
                <td className="pr-3 pt-1 font-semibold">Date</td>
                <td className="pt-1">{formatDocDate(invoice.invoiceDate || invoice.createdAt)}</td>
              </tr>
              <tr>
                <td className="pr-3 pt-1 font-semibold">Period</td>
                <td className="pt-1">
                  {formatDocDate(invoice.periodStart)} – {formatDocDate(invoice.periodEnd)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Office header */}
        <div className="mb-3 border-b border-black pb-3 text-center">
          <p className="text-base font-bold uppercase tracking-wide">{office.name}</p>
          {headerLines.map((line, i) => (
            <p key={i} className="text-xs text-gray-800">
              {line}
            </p>
          ))}
          <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
            {office.phone && <span>Ph:No: {office.phone}</span>}
            {office.gstNumber && <span>GST:No: {office.gstNumber}</span>}
          </div>
        </div>

        {editor ? (
          <InvoiceSupplyTypeControls charges={charges} onChange={editor.onChargesChange} className="mb-2" />
        ) : null}
        {sezNote ? (
          <div
            className="mb-3 border border-black bg-orange-50 px-3 py-2 text-center text-xs font-bold uppercase leading-snug print:bg-white"
            data-testid="text-sez-note"
          >
            {sezNote}
          </div>
        ) : null}

        {/* Bill to / summary */}
        <table className="mb-3 w-full border border-black text-sm">
          <thead>
            <tr className="bg-gray-100">
              <th className="w-1/2 border-r border-black p-2 text-left font-semibold">Bill To</th>
              <th className="w-1/2 p-2 text-left font-semibold">Summary</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border-r border-t border-black p-3 align-top">
                <p className="font-bold uppercase">{billTo.name}</p>
                {billTo.address ? <p className="mt-1 text-xs uppercase">{billTo.address}</p> : null}
                {[billTo.city, billTo.state, billTo.pincode].some(Boolean) ? (
                  <p className="mt-1 text-xs uppercase">
                    {[billTo.city, billTo.state, billTo.pincode].filter(Boolean).join(" - ")}
                  </p>
                ) : null}
                {billTo.phone ? <p className="mt-1 text-xs">Ph: {billTo.phone}</p> : null}
                {billTo.email ? <p className="mt-1 text-xs">{billTo.email}</p> : null}
                {billTo.gstNumber ? <p className="mt-1 text-xs font-semibold">GSTIN: {billTo.gstNumber}</p> : null}
              </td>
              <td className="border-t border-black p-3 align-top text-xs">
                <p>Shipments: {items.length}</p>
                <p className="mt-1">Total weight: {totalWeight.toFixed(2)} kg</p>
                <p className="mt-1 text-sm font-bold">Amount due: ₹{money(totals.totalAmount)}</p>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Shipments */}
        <div className="mb-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border border-black text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="w-8 border-b border-r border-black p-1.5 text-left font-semibold">#</th>
                <th className="border-b border-r border-black p-1.5 text-left font-semibold">Date</th>
                <th className="border-b border-r border-black p-1.5 text-left font-semibold">Booking ID</th>
                <th className="border-b border-r border-black p-1.5 text-left font-semibold">Route</th>
                <th className="border-b border-r border-black p-1.5 text-right font-semibold">Wt (Kg)</th>
                <th className="border-b border-r border-black p-1.5 text-right font-semibold">Amount</th>
                <th className="border-b border-black p-1.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={item.id}>
                  <td className="border-r border-t border-black p-1.5 align-top">{i + 1}</td>
                  <td className="whitespace-nowrap border-r border-t border-black p-1.5 align-top">
                    {item.shippedAt
                      ? new Date(item.shippedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" })
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap border-r border-t border-black p-1.5 align-top font-mono">
                    {item.bookingNumber}
                  </td>
                  <td className="border-r border-t border-black p-1.5 align-top">
                    {item.origin || "—"} → {item.destination || "—"}
                  </td>
                  <td className="border-r border-t border-black p-1.5 text-right align-top tabular-nums">
                    {toN(item.weight) ? toN(item.weight).toFixed(2) : "—"}
                  </td>
                  <td className="border-r border-t border-black p-1.5 text-right align-top tabular-nums">
                    {editor ? (
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        aria-label={`Amount for ${item.bookingNumber}`}
                        className={editInput}
                        value={editor.lineAmounts[item.id] ?? String(toN(item.subtotal))}
                        onChange={(event) => editor.onLineAmountChange(item.id, event.target.value)}
                        data-testid={`input-line-amount-${i}`}
                      />
                    ) : (
                      money(item.subtotalN)
                    )}
                  </td>
                  <td className="border-t border-black p-1.5 text-right align-top tabular-nums">{money(lineTotal(item))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <table className={`mb-3 ml-auto w-full border border-black text-sm ${editor ? "max-w-md" : "max-w-xs"}`}>
          <tbody>
            <tr>
              <td className="border-b border-black p-2 font-medium">Amount</td>
              <td className="border-b border-l border-black p-2 text-right font-semibold tabular-nums">
                {money(totals.subtotal)}
              </td>
            </tr>
            {editor || totals.fuelAmount > 0 ? (
              <tr>
                <td className="border-b border-black p-2 align-top font-medium">
                  {fuelLabel(charges)}
                  {editor ? (
                    <InvoiceChargeControls
                      kind="fuel"
                      charges={charges}
                      onChange={editor.onChargesChange}
                      className="mt-1.5"
                    />
                  ) : null}
                </td>
                <td className="border-b border-l border-black p-2 text-right align-top font-semibold tabular-nums">
                  {money(totals.fuelAmount)}
                </td>
              </tr>
            ) : null}
            {editor || charges.gstMode !== "none" ? (
            <tr>
              <td className="border-b border-black p-2 align-top font-medium">
                {gstLabel(charges)}
                {editor ? (
                  <InvoiceChargeControls
                    kind="gst"
                    charges={charges}
                    onChange={editor.onChargesChange}
                    currentGstAmount={totals.gstAmount}
                    defaultGstRate={settings.gstRate}
                    className="mt-1.5"
                  />
                ) : null}
              </td>
              <td className="border-b border-l border-black p-2 text-right align-top font-semibold tabular-nums">
                {money(totals.gstAmount)}
              </td>
            </tr>
            ) : null}
            <tr className="bg-gray-50">
              <td className="p-2 font-bold">Total Amount (₹)</td>
              <td className="border-l border-black p-2 text-right text-base font-bold tabular-nums">
                {money(totals.totalAmount)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Terms */}
        <div className="mb-3 border border-black p-3 text-xs text-gray-800">
          {invoice.notes ? (
            <p className="mb-2">
              <span className="font-semibold">Notes:</span> {invoice.notes}
            </p>
          ) : null}
          <p className="mb-1 font-semibold">Terms &amp; Conditions:</p>
          <p>{settings.termsAndConditions}</p>
          <p className="mt-2 font-semibold">Contact Us:</p>
          <p>{settings.contactNotice}</p>
        </div>

        {settings.showSignatures && (
          <table className="mb-3 w-full border border-black text-sm">
            <tbody>
              <tr>
                <td className="h-16 w-1/2 align-bottom p-2 font-medium">Authorised Signatory</td>
              </tr>
            </tbody>
          </table>
        )}

        <div className="mt-2 flex flex-col justify-between gap-1 border-t border-black pt-2 text-xs sm:flex-row">
          <span>Email: {settings.contactEmail}</span>
          <span>Website: {settings.website}</span>
        </div>
        {settings.footerNote && <p className="mt-2 text-center text-xs text-gray-600">{settings.footerNote}</p>}
      </div>
      <style>{`
        @media print {
          .xgoo-doc { max-width: 100% !important; margin: 0 !important; }
          .xgoo-doc * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
    </div>
  );
}
