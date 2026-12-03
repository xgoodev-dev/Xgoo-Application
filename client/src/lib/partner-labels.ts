import { apiRequest } from "@/lib/queryClient";

export type PartnerLabelKind =
  | "shipping"
  | "vendor"
  | "box"
  | "invoice"
  | "authority"
  | "vendorInvoice"
  | "printAwb";

export type PartnerLabelsResponse = {
  partner: "delhivery" | "world_first" | string;
  awb: string;
  forwardingNo?: string | null;
  shippingLabelUrl?: string | null;
  vendorLabelUrl?: string | null;
  boxLabelUrl?: string | null;
  invoiceUrl?: string | null;
  authorityLetterUrl?: string | null;
  vendorInvoiceUrl?: string | null;
  printAwbUrl?: string | null;
  available?: string[];
  openUrl?: string | null;
};

const LABEL_NAMES: Record<PartnerLabelKind, string> = {
  shipping: "Print AWB",
  printAwb: "Print AWB",
  vendor: "Vendor AWB",
  box: "Label",
  invoice: "Invoice",
  authority: "Authority Letter",
  vendorInvoice: "Vendor Invoice",
};

/** Hub button kind → World First `available[]` id */
export function partnerLabelAvailabilityId(kind: PartnerLabelKind): string {
  switch (kind) {
    case "shipping":
    case "printAwb":
      return "printAwb";
    case "vendor":
      return "vendorAwb";
    case "box":
      return "label";
    case "invoice":
      return "invoice";
    case "authority":
      return "authority";
    case "vendorInvoice":
      return "vendorInvoice";
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function normalizePartnerLabels(data: Record<string, unknown>): PartnerLabelsResponse {
  const shipping =
    (data.shippingLabelUrl as string | null | undefined) ||
    (data.printAwbUrl as string | null | undefined) ||
    (data.labelUrl as string | null | undefined) ||
    null;
  const vendor = (data.vendorLabelUrl as string | null | undefined) || null;
  return {
    partner: String(data.partner || "world_first"),
    awb: String(data.awb || ""),
    forwardingNo: (data.forwardingNo as string | null | undefined) ?? null,
    shippingLabelUrl: shipping,
    vendorLabelUrl: vendor,
    boxLabelUrl: (data.boxLabelUrl as string | null | undefined) ?? null,
    invoiceUrl: (data.invoiceUrl as string | null | undefined) ?? null,
    authorityLetterUrl: (data.authorityLetterUrl as string | null | undefined) ?? null,
    vendorInvoiceUrl: (data.vendorInvoiceUrl as string | null | undefined) ?? null,
    printAwbUrl:
      (data.printAwbUrl as string | null | undefined) ||
      (data.shippingLabelUrl as string | null | undefined) ||
      null,
    available: Array.isArray(data.available) ? (data.available as string[]) : undefined,
    openUrl: (data.openUrl as string | null | undefined) ?? null,
  };
}

export async function probePartnerLabels(shipmentId: string): Promise<PartnerLabelsResponse> {
  const res = await apiRequest("GET", `/api/shipments/${shipmentId}/partner-labels?probe=1`);
  return normalizePartnerLabels((await res.json()) as Record<string, unknown>);
}

export async function fetchPartnerLabels(
  shipmentId: string,
  kind?: PartnerLabelKind,
): Promise<PartnerLabelsResponse> {
  try {
    const qs = kind ? `?kind=${encodeURIComponent(kind)}` : "";
    const res = await apiRequest("GET", `/api/shipments/${shipmentId}/partner-labels${qs}`);
    return normalizePartnerLabels((await res.json()) as Record<string, unknown>);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!/404/.test(message) || kind) throw error;
    const res = await apiRequest("GET", `/api/shipments/${shipmentId}/world-first-label`);
    const raw = (await res.json()) as Record<string, unknown>;
    return normalizePartnerLabels({ ...raw, partner: "world_first" });
  }
}

export function pickPartnerLabelUrl(
  data: PartnerLabelsResponse,
  kind: PartnerLabelKind,
): string | null {
  if (data.openUrl) return data.openUrl;
  switch (kind) {
    case "shipping":
    case "printAwb":
      return data.printAwbUrl || data.shippingLabelUrl || null;
    case "vendor":
      return data.vendorLabelUrl || null;
    case "box":
      return data.boxLabelUrl || null;
    case "invoice":
      return data.invoiceUrl || null;
    case "authority":
      return data.authorityLetterUrl || null;
    case "vendorInvoice":
      return data.vendorInvoiceUrl || null;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export function partnerLabelDisplayName(kind: PartnerLabelKind): string {
  return LABEL_NAMES[kind];
}

export async function openPartnerLabel(
  shipmentId: string,
  kind: PartnerLabelKind = "shipping",
): Promise<PartnerLabelsResponse & { openUrl: string }> {
  const data = await fetchPartnerLabels(shipmentId, kind);
  const openUrl = pickPartnerLabelUrl(data, kind);
  if (!openUrl) {
    const missingVendor =
      kind === "vendor" || kind === "vendorInvoice"
        ? " World First only shows this after the vendor (e.g. UPS) issues it — same as on Xpresion."
        : "";
    throw new Error(`No ${LABEL_NAMES[kind]} is available for this AWB yet.${missingVendor}`);
  }
  window.open(openUrl, "_blank", "noopener,noreferrer");
  return { ...data, openUrl };
}
