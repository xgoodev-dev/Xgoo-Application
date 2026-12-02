import { apiRequest } from "@/lib/queryClient";

export type PartnerLabelKind = "shipping" | "vendor" | "box" | "invoice";

export type PartnerLabelsResponse = {
  partner: "delhivery" | "world_first" | string;
  awb: string;
  forwardingNo?: string | null;
  shippingLabelUrl?: string | null;
  vendorLabelUrl?: string | null;
  boxLabelUrl?: string | null;
  invoiceUrl?: string | null;
};

function normalizePartnerLabels(data: Record<string, unknown>): PartnerLabelsResponse {
  const shipping =
    (data.shippingLabelUrl as string | null | undefined) ||
    (data.labelUrl as string | null | undefined) ||
    null;
  const vendor =
    (data.vendorLabelUrl as string | null | undefined) ||
    (data.labelUrl as string | null | undefined) ||
    shipping;
  return {
    partner: String(data.partner || "world_first"),
    awb: String(data.awb || ""),
    forwardingNo: (data.forwardingNo as string | null | undefined) ?? null,
    shippingLabelUrl: shipping,
    vendorLabelUrl: vendor,
    boxLabelUrl: (data.boxLabelUrl as string | null | undefined) ?? null,
    invoiceUrl: (data.invoiceUrl as string | null | undefined) ?? null,
  };
}

export async function fetchPartnerLabels(shipmentId: string): Promise<PartnerLabelsResponse> {
  try {
    const res = await apiRequest("GET", `/api/shipments/${shipmentId}/partner-labels`);
    return normalizePartnerLabels((await res.json()) as Record<string, unknown>);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Stale Hub process may not have /partner-labels yet — fall back to WF print route.
    if (!/404/.test(message)) throw error;
    const res = await apiRequest("GET", `/api/shipments/${shipmentId}/world-first-label`);
    const raw = (await res.json()) as Record<string, unknown>;
    return normalizePartnerLabels({ ...raw, partner: "world_first" });
  }
}

export function pickPartnerLabelUrl(
  data: PartnerLabelsResponse,
  kind: PartnerLabelKind,
): string | null {
  switch (kind) {
    case "shipping":
      return data.shippingLabelUrl || data.vendorLabelUrl || null;
    case "vendor":
      return data.vendorLabelUrl || data.shippingLabelUrl || null;
    case "box":
      return data.boxLabelUrl || null;
    case "invoice":
      return data.invoiceUrl || null;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export async function openPartnerLabel(
  shipmentId: string,
  kind: PartnerLabelKind = "shipping",
): Promise<PartnerLabelsResponse & { openUrl: string }> {
  const data = await fetchPartnerLabels(shipmentId);
  const openUrl = pickPartnerLabelUrl(data, kind);
  if (!openUrl) {
    const labels: Record<PartnerLabelKind, string> = {
      shipping: "courier shipping label",
      vendor: "vendor AWB label",
      box: "box label",
      invoice: "invoice PDF",
    };
    throw new Error(`No ${labels[kind]} is available for this shipment yet.`);
  }
  window.open(openUrl, "_blank", "noopener,noreferrer");
  return { ...data, openUrl };
}
