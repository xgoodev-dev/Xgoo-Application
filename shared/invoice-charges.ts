import { z } from "zod";

/**
 * Invoice-level charges on a consolidated invoice: a fuel surcharge and GST, each editable by staff.
 *
 * Fuel:  percent → % of the freight subtotal;  amount → fixed ₹.
 * GST:   lines   → GST already on each shipment line, plus GST at `gstValue`% on the fuel surcharge
 *                  (the default; matches invoices made before charges were editable);
 *        percent → `gstValue`% of (freight + fuel);
 *        amount  → fixed ₹ `gstValue`;
 *        none    → no GST on this invoice.
 *
 * Supply type: regular, or a supply to an SEZ unit/developer — under LUT without IGST (GST forced to none)
 * or on payment of IGST. SEZ invoices print the declaration from `supplyTypeNote` above the line items.
 */
export const FUEL_MODES = ["percent", "amount"] as const;
export const GST_MODES = ["lines", "percent", "amount", "none"] as const;
export const SUPPLY_TYPES = ["regular", "sez_lut", "sez_igst"] as const;
export type FuelMode = (typeof FUEL_MODES)[number];
export type GstMode = (typeof GST_MODES)[number];
export type SupplyType = (typeof SUPPLY_TYPES)[number];

export const SUPPLY_TYPE_LABELS: Record<SupplyType, string> = {
  regular: "Regular",
  sez_lut: "SEZ · without IGST (LUT)",
  sez_igst: "SEZ · with IGST",
};

export type InvoiceChargeSettings = {
  fuelMode: FuelMode;
  fuelValue: number;
  gstMode: GstMode;
  gstValue: number;
  supplyType: SupplyType;
  /** LUT ARN / reference, printed on SEZ-under-LUT invoices. */
  lutNumber: string;
};

export type InvoiceChargeLine = { subtotal: number; gstAmount: number };

export type InvoiceChargeTotals = {
  subtotal: number;
  fuelAmount: number;
  taxableAmount: number;
  gstAmount: number;
  totalAmount: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number.parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export const invoiceChargeSettingsSchema = z.object({
  fuelMode: z.enum(FUEL_MODES).default("percent"),
  fuelValue: z.coerce.number().min(0, "Fuel can't be negative").max(10_000_000).default(0),
  gstMode: z.enum(GST_MODES).default("lines"),
  gstValue: z.coerce.number().min(0, "GST can't be negative").max(10_000_000).default(0),
  supplyType: z.enum(SUPPLY_TYPES).default("regular"),
  lutNumber: z.string().trim().max(60).default(""),
});

export function defaultInvoiceCharges(officeGstRate: number): InvoiceChargeSettings {
  return { fuelMode: "percent", fuelValue: 0, gstMode: "lines", gstValue: officeGstRate, supplyType: "regular", lutNumber: "" };
}

/** SEZ under LUT carries no GST; everything else keeps the chosen GST mode. */
export function normalizeInvoiceCharges(charges: InvoiceChargeSettings): InvoiceChargeSettings {
  return charges.supplyType === "sez_lut" ? { ...charges, gstMode: "none" } : charges;
}

/** Declaration printed above the line items on SEZ invoices; null for regular invoices. */
export function supplyTypeNote(charges: Pick<InvoiceChargeSettings, "supplyType" | "lutNumber">): string | null {
  if (charges.supplyType === "sez_lut") {
    const lut = charges.lutNumber.trim();
    return (
      "SUPPLY MEANT FOR SEZ UNIT / SEZ DEVELOPER FOR AUTHORISED OPERATIONS UNDER LETTER OF UNDERTAKING (LUT) " +
      "WITHOUT PAYMENT OF INTEGRATED TAX (IGST)." +
      (lut ? ` LUT ARN: ${lut}.` : "")
    );
  }
  if (charges.supplyType === "sez_igst") {
    return "SUPPLY MEANT FOR SEZ UNIT / SEZ DEVELOPER FOR AUTHORISED OPERATIONS ON PAYMENT OF INTEGRATED TAX (IGST).";
  }
  return null;
}

/** Charges stored on an invoice row; invoices made before this feature read as "lines" GST and no fuel. */
export function invoiceChargesFromRow(
  row: {
    fuelMode?: string | null;
    fuelValue?: unknown;
    gstMode?: string | null;
    gstValue?: unknown;
    supplyType?: string | null;
    lutNumber?: string | null;
  },
  officeGstRate: number,
): InvoiceChargeSettings {
  const fuelMode = (FUEL_MODES as readonly string[]).includes(row.fuelMode || "") ? (row.fuelMode as FuelMode) : "percent";
  const gstMode = (GST_MODES as readonly string[]).includes(row.gstMode || "") ? (row.gstMode as GstMode) : "lines";
  const supplyType = (SUPPLY_TYPES as readonly string[]).includes(row.supplyType || "")
    ? (row.supplyType as SupplyType)
    : "regular";
  const gstValue = row.gstValue == null || row.gstValue === "" ? officeGstRate : num(row.gstValue);
  return { fuelMode, fuelValue: num(row.fuelValue), gstMode, gstValue, supplyType, lutNumber: row.lutNumber || "" };
}

export function computeInvoiceCharges(
  lines: InvoiceChargeLine[],
  charges: InvoiceChargeSettings,
): InvoiceChargeTotals {
  const subtotal = round2(lines.reduce((sum, line) => sum + num(line.subtotal), 0));
  const fuelAmount = round2(
    charges.fuelMode === "percent" ? (subtotal * Math.max(0, charges.fuelValue)) / 100 : Math.max(0, charges.fuelValue),
  );
  const taxableAmount = round2(subtotal + fuelAmount);
  let gstAmount: number;
  switch (charges.gstMode) {
    case "lines":
      gstAmount =
        lines.reduce((sum, line) => sum + num(line.gstAmount), 0) + (fuelAmount * Math.max(0, charges.gstValue)) / 100;
      break;
    case "percent":
      gstAmount = (taxableAmount * Math.max(0, charges.gstValue)) / 100;
      break;
    case "amount":
      gstAmount = Math.max(0, charges.gstValue);
      break;
    case "none":
      gstAmount = 0;
      break;
    default: {
      const exhaustive: never = charges.gstMode;
      gstAmount = exhaustive;
    }
  }
  gstAmount = round2(gstAmount);
  return { subtotal, fuelAmount, taxableAmount, gstAmount, totalAmount: round2(taxableAmount + gstAmount) };
}

/** Line GST follows the line's original GST ratio when staff change its amount. */
export function rescaleLineGst(line: { subtotal: number; gstAmount: number }, newSubtotal: number): number {
  const sub = num(line.subtotal);
  if (sub <= 0) return 0;
  return round2((num(line.gstAmount) / sub) * Math.max(0, newSubtotal));
}

export function fuelLabel(charges: Pick<InvoiceChargeSettings, "fuelMode" | "fuelValue">): string {
  return charges.fuelMode === "percent" ? `Fuel surcharge ${formatRate(charges.fuelValue)}%` : "Fuel surcharge";
}

export function gstLabel(
  charges: Pick<InvoiceChargeSettings, "gstMode" | "gstValue"> & Partial<Pick<InvoiceChargeSettings, "supplyType">>,
): string {
  const tax = charges.supplyType === "sez_igst" ? "IGST" : "GST";
  if (charges.gstMode === "none") return `${tax} (not charged)`;
  return charges.gstMode === "amount" ? tax : `${tax} ${formatRate(charges.gstValue)}%`;
}

function formatRate(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
