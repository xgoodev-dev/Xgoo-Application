export const SHIPMENT_IMPORT_SOURCES = ["hub", "delhivery", "world_first"] as const;

export type ShipmentImportSource = (typeof SHIPMENT_IMPORT_SOURCES)[number];

export const SHIPMENT_IMPORT_SOURCE_LABELS: Record<ShipmentImportSource, string> = {
  hub: "Booked in XGoo Hub",
  delhivery: "Pulled from Delhivery",
  world_first: "Pulled from World First",
};

export function isPartnerPulledSource(value?: string | null): value is Exclude<ShipmentImportSource, "hub"> {
  return value === "delhivery" || value === "world_first";
}

export function shipmentImportSourceLabel(value?: string | null): string | null {
  if (!value) return null;
  if (value === "hub" || value === "delhivery" || value === "world_first") {
    return SHIPMENT_IMPORT_SOURCE_LABELS[value];
  }
  return null;
}
