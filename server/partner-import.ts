import type { Branch, CourierPartner, InsertShipment, Office } from "@shared/schema";
import { isDelhiveryPartner } from "@shared/delhivery";
import { isWorldFirstPartner } from "@shared/world-first";
import type { ShipmentImportSource } from "@shared/partner-import";
import {
  listDelhiveryOneShipments,
  type DelhiveryOneListedShipment,
} from "./integrations/delhivery-one-mcp";
import {
  formatWorldFirstDay,
  listWorldFirstPendingAwbs,
  type WorldFirstPendingAwb,
} from "./integrations/world-first-portal";
import {
  getWorldFirstConfigFromEnv,
  trackWorldFirstShipment,
  type WorldFirstTrackResult,
} from "./integrations/world-first";
import { ensureHubBookingColumns, storage } from "./storage";

export type PartnerPullSummary = {
  delhivery: { created: number; updated: number; skipped: number; error?: string };
  worldFirst: { created: number; updated: number; skipped: number; error?: string };
};

type LocationFallback = {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};

function phoneOrPlaceholder(value?: string | null): string {
  const digits = (value || "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return "0000000000";
}

function moneyText(value: number | null | undefined, fallback = "0"): string {
  if (value == null || !Number.isFinite(value)) return fallback;
  return String(Math.round(value * 100) / 100);
}

function isWeakText(value?: string | null): boolean {
  const text = (value || "").trim().toLowerCase();
  if (!text) return true;
  return (
    text === "office address" ||
    text === "address unavailable" ||
    text === "pickup location" ||
    text === "courier point" ||
    text === "destination" ||
    text === "consignee address" ||
    text === "us" ||
    text === "in" ||
    text === "ind" ||
    text === "india"
  );
}

function mapDelhiveryStatus(status: string): string {
  const s = status.toLowerCase();
  if (/cancel|rto|returned|lost/.test(s)) return "cancelled";
  if (/deliver/.test(s)) return "delivered";
  if (/transit|dispatched|ofd|out for|bag|in.?scan|reached/.test(s)) return "in_transit";
  if (/pickup|picked|manifest|ready|booked|uploaded/.test(s)) return "picked_up";
  return "booked";
}

function mapWorldFirstStatus(status: string): string {
  const s = status.toLowerCase();
  if (/cancel|void|rto|return/.test(s)) return "cancelled";
  if (/deliver/.test(s)) return "delivered";
  if (/transit|depart|arriv|facility|out for|customs|warehouse|export|import|processing|loaded/.test(s)) {
    return "in_transit";
  }
  if (/pickup|picked|label|book/.test(s)) return "picked_up";
  return "booked";
}

function locationFallback(office: Office | undefined, branch: Branch | null | undefined): LocationFallback {
  return {
    name: branch?.name || office?.name || "XGoo Hub",
    phone: phoneOrPlaceholder(branch?.phone || office?.phone),
    address: (branch?.address || office?.address || "").trim() || "Address unavailable",
    city: branch?.city || office?.city || "",
    state: branch?.state || office?.state || "",
    pincode: branch?.pincode || office?.pincode || "",
  };
}

function findPartner(
  partners: CourierPartner[],
  kind: "delhivery" | "world_first",
): CourierPartner | undefined {
  return partners.find((partner) =>
    kind === "delhivery"
      ? isDelhiveryPartner(partner.code, partner.name)
      : isWorldFirstPartner(partner.code, partner.name),
  );
}

function pendingAwb(row: WorldFirstPendingAwb): string {
  return String(
    row.Awbno ||
      row.AWBNo ||
      row.awbno ||
      row.AwbNo ||
      row.AWB ||
      row.ForwardingNo ||
      "",
  ).trim();
}

function pendingCell(row: WorldFirstPendingAwb, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return "";
}

async function upsertByAwb(input: {
  officeId: string;
  branchId?: string | null;
  partnerId?: string | null;
  awb: string;
  importSource: ShipmentImportSource;
  patch: Partial<InsertShipment>;
  create: InsertShipment;
}): Promise<"created" | "updated" | "skipped"> {
  const existing = await storage.getShipmentByOfficeAndTracking(input.officeId, input.awb);
  if (existing) {
    await storage.updateShipmentImport(existing.id, {
      ...input.patch,
      importSource: existing.importSource === "hub" ? "hub" : input.importSource,
      partnerSyncStatus: "synced",
      partnerSyncedAt: new Date(),
      externalAwb: input.awb,
      awbNumber: existing.awbNumber || input.awb,
      courierPartnerId: existing.courierPartnerId || input.partnerId || null,
      branchId: existing.branchId || input.branchId || null,
    });
    return "updated";
  }
  await storage.createShipment(
    {
      ...input.create,
      officeId: input.officeId,
      branchId: input.branchId || null,
      courierPartnerId: input.partnerId || null,
      importSource: input.importSource,
      externalAwb: input.awb,
      awbNumber: input.awb,
      partnerSyncStatus: "synced",
      partnerSyncedAt: new Date(),
      partnerSyncError: null,
    },
    null,
    "SR",
  );
  return "created";
}

function delhiveryToCreate(
  row: DelhiveryOneListedShipment,
  office: Office | undefined,
  partnerId: string | undefined,
  fallback: LocationFallback,
): { create: InsertShipment; patch: Partial<InsertShipment> } {
  const amount = moneyText(row.grandTotal, "0");
  const cod = row.codAmount != null && row.codAmount > 0;
  const weakSenderAddress = isWeakText(row.senderAddress);
  const weakSenderPhone = phoneOrPlaceholder(row.senderPhone) === "0000000000";
  const patch: Partial<InsertShipment> = {
    channelOrderId: row.orderNumber,
    pickupLocationName: row.pickupLocationName,
    senderName: row.senderName || fallback.name,
    senderPhone: weakSenderPhone ? fallback.phone : phoneOrPlaceholder(row.senderPhone),
    senderAddress: weakSenderAddress ? fallback.address : row.senderAddress,
    senderCity: row.senderCity || fallback.city,
    senderState: row.senderState || fallback.state,
    senderPincode: row.senderPincode || fallback.pincode,
    senderCountry: "India",
    receiverName: row.receiverName,
    receiverPhone: phoneOrPlaceholder(row.receiverPhone),
    receiverAddress: row.receiverAddress,
    receiverCity: row.receiverCity,
    receiverState: row.receiverState,
    receiverPincode: row.receiverPincode,
    receiverCountry: "India",
    weight: String(row.weightKg),
    numberOfPieces: row.pieces,
    contentDescription: row.productDescription,
    serviceType: /express/i.test(row.shippingMode || "") ? "air" : "surface",
    orderPaymentType: cod ? "cod" : "prepaid",
    collectableAmount: cod ? moneyText(row.codAmount) : null,
    shippingCharges: amount,
    totalAmount: amount,
    baseAmount: amount,
    currency: row.currency || "INR",
    shipmentType: "domestic",
    status: mapDelhiveryStatus(row.status),
  };
  const create: InsertShipment = {
    ...patch,
    officeId: office?.id || "",
    courierPartnerId: partnerId || null,
    senderName: patch.senderName!,
    senderPhone: patch.senderPhone!,
    senderAddress: patch.senderAddress!,
    receiverName: patch.receiverName!,
    receiverPhone: patch.receiverPhone!,
    receiverAddress: patch.receiverAddress!,
    weight: patch.weight!,
    serviceType: patch.serviceType || "surface",
    orderPaymentType: patch.orderPaymentType || "prepaid",
    totalAmount: patch.totalAmount || "0",
    baseAmount: patch.baseAmount || "0",
    shipmentType: "domestic",
    status: patch.status || "booked",
    importSource: "delhivery",
  };
  return { create, patch };
}

function worldFirstToCreate(
  row: WorldFirstPendingAwb,
  office: Office | undefined,
  partnerId: string | undefined,
  fallback: LocationFallback,
): { awb: string; create: InsertShipment; patch: Partial<InsertShipment> } | null {
  const awb = pendingAwb(row);
  if (!awb) return null;
  const origin = pendingCell(row, ["Origin", "org", "OriginName"]);
  const destinationCode = pendingCell(row, ["Destination_code", "DestinationCode", "dest"]);
  const destination = pendingCell(row, ["Destination", "DestinationName"]);
  const vendor = pendingCell(row, ["Vendor", "VendorName", "vendor_name"]);
  const weightRaw = pendingCell(row, ["ChargedWeight", "Weight", "ActlWeight"]);
  const amountRaw = pendingCell(row, [
    "total_amount",
    "Amount",
    "Freight",
    "Total",
    "GrandTotal",
    "ChargedAmount",
  ]);
  const weight = Number.parseFloat(weightRaw) || 0.5;
  const amount = Number.parseFloat(amountRaw);
  const amountText = Number.isFinite(amount) && amount > 0 ? moneyText(amount) : "0";
  const shipper =
    pendingCell(row, ["Shipper_Name", "ShipperName", "Shipper"]) || fallback.name;
  const consignee =
    pendingCell(row, ["Consignee_Name", "ConsigneeName", "Consignee", "Receiver"]) ||
    destination ||
    "Consignee";
  const looksIntl = Boolean(
    (destinationCode && destinationCode.toUpperCase() !== "IN" && destinationCode.toUpperCase() !== "IND") ||
      (destination && !/india|ind\b/i.test(destination)),
  );
  const voided = /true|1|yes/i.test(pendingCell(row, ["VoidStatus", "voidstatus", "Void"]));
  const receiverPlace = destination || destinationCode || "Destination";
  const patch: Partial<InsertShipment> = {
    channelOrderId: pendingCell(row, ["Ref_no", "RefNo", "CustomerRefNo"]) || null,
    senderName: shipper,
    senderPhone: fallback.phone,
    senderAddress: fallback.address,
    senderCity: origin || fallback.city,
    senderState: fallback.state,
    senderPincode: fallback.pincode,
    senderCountry: "India",
    receiverName: consignee,
    receiverPhone: phoneOrPlaceholder(pendingCell(row, ["Mobile", "Phone", "ConsigneeMobile"])),
    receiverAddress: pendingCell(row, ["Address", "ConsigneeAddress"]) || receiverPlace,
    receiverCity: destination || destinationCode || "",
    receiverCountry: looksIntl ? destination || destinationCode || null : "India",
    destinationCode: destinationCode || null,
    destinationCountry: looksIntl ? destination || destinationCode : null,
    shipmentType: looksIntl ? "international" : "domestic",
    weight: String(weight),
    numberOfPieces: Number.parseInt(pendingCell(row, ["Pcs", "Pieces", "NoOfPcs"]) || "1", 10) || 1,
    partnerVendor: vendor || null,
    shippingCharges: amountText,
    totalAmount: amountText,
    baseAmount: amountText,
    serviceType: "air",
    orderPaymentType: "prepaid",
    contentDescription: pendingCell(row, ["Content", "Product"]) || "World First shipment",
    status: voided ? "cancelled" : "booked",
  };
  const create: InsertShipment = {
    ...patch,
    officeId: office?.id || "",
    courierPartnerId: partnerId || null,
    senderName: patch.senderName!,
    senderPhone: patch.senderPhone!,
    senderAddress: patch.senderAddress!,
    receiverName: patch.receiverName!,
    receiverPhone: patch.receiverPhone!,
    receiverAddress: patch.receiverAddress!,
    weight: patch.weight!,
    serviceType: "air",
    orderPaymentType: "prepaid",
    totalAmount: amountText,
    baseAmount: amountText,
    shipmentType: patch.shipmentType || "domestic",
    status: patch.status || "booked",
    importSource: "world_first",
  };
  return { awb, create, patch };
}

function applyWorldFirstTrack(
  patch: Partial<InsertShipment>,
  track: WorldFirstTrackResult,
): Partial<InsertShipment> {
  const destinationName = track.destinationCountry || track.destination;
  const next: Partial<InsertShipment> = {
    ...patch,
    senderName: track.shipperName || patch.senderName,
    senderCity: track.origin || patch.senderCity,
    senderCountry: track.originCountry || patch.senderCountry || "India",
    receiverName: track.consigneeName || patch.receiverName,
    receiverCountry: destinationName || patch.receiverCountry,
    destinationCountry: destinationName || patch.destinationCountry,
    partnerVendor: track.vendor || patch.partnerVendor,
    partnerService: track.serviceName || patch.partnerService,
    channelOrderId: track.refNo || patch.channelOrderId,
    weight: track.weight || patch.weight,
    status: mapWorldFirstStatus(track.status),
  };
  if (destinationName) {
    next.receiverAddress = isWeakText(patch.receiverAddress) ? destinationName : patch.receiverAddress;
    next.receiverCity = isWeakText(patch.receiverCity) ? destinationName : patch.receiverCity;
    next.shipmentType = /india/i.test(destinationName) ? "domestic" : "international";
  }
  if (track.vendorAwb) {
    next.contentDescription = [
      patch.contentDescription && patch.contentDescription !== "World First shipment"
        ? patch.contentDescription
        : null,
      `Vendor AWB ${track.vendorAwb}`,
      track.serviceName ? `Service ${track.serviceName}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return next;
}

async function resolvePullBranch(officeId: string, preferred?: string | null): Promise<Branch | null> {
  const branches = await storage.getBranchesByOffice(officeId);
  const active = branches.filter((branch) => branch.isActive !== false);
  if (preferred) {
    return active.find((branch) => branch.id === preferred) || active[0] || null;
  }
  return active.find((branch) => branch.isPrimary) || active[0] || null;
}

export async function pullPartnerShipmentsIntoHub(input: {
  officeId: string;
  branchId?: string | null;
  days?: number;
}): Promise<PartnerPullSummary> {
  await ensureHubBookingColumns();
  const office = await storage.getOffice(input.officeId);
  const partners = await storage.getPartnersByOffice(input.officeId);
  const delhiveryPartner = findPartner(partners, "delhivery");
  const worldFirstPartner = findPartner(partners, "world_first");
  const branch = await resolvePullBranch(input.officeId, input.branchId);
  const branchId = branch?.id || null;
  const fallback = locationFallback(office, branch);
  const days = Math.max(1, input.days ?? 365);
  const wfConfig = getWorldFirstConfigFromEnv();

  const summary: PartnerPullSummary = {
    delhivery: { created: 0, updated: 0, skipped: 0 },
    worldFirst: { created: 0, updated: 0, skipped: 0 },
  };

  try {
    const rows = await listDelhiveryOneShipments({ days, pageSize: 100, maxPages: 40 });
    for (const row of rows) {
      const mapped = delhiveryToCreate(row, office, delhiveryPartner?.id, fallback);
      const result = await upsertByAwb({
        officeId: input.officeId,
        branchId,
        partnerId: delhiveryPartner?.id,
        awb: row.awb,
        importSource: "delhivery",
        patch: { ...mapped.patch, ...(branchId ? { branchId } : {}) },
        create: mapped.create,
      });
      summary.delhivery[result] += 1;
    }
  } catch (error) {
    summary.delhivery.error = error instanceof Error ? error.message : "Delhivery pull failed";
  }

  if (wfConfig) {
    try {
      const to = new Date();
      const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const rows = await listWorldFirstPendingAwbs({
        fromDate: formatWorldFirstDay(from),
        toDate: formatWorldFirstDay(to),
      });
      for (const row of rows) {
        const mapped = worldFirstToCreate(row, office, worldFirstPartner?.id, fallback);
        if (!mapped) {
          summary.worldFirst.skipped += 1;
          continue;
        }
        let patch = mapped.patch;
        let create = mapped.create;
        try {
          const track = await trackWorldFirstShipment(wfConfig, mapped.awb);
          patch = applyWorldFirstTrack(patch, track);
          create = { ...create, ...patch, importSource: "world_first" };
        } catch {
          // Pending list still imports even if tracking enrichment fails for one AWB.
        }
        const result = await upsertByAwb({
          officeId: input.officeId,
          branchId,
          partnerId: worldFirstPartner?.id,
          awb: mapped.awb,
          importSource: "world_first",
          patch: { ...patch, ...(branchId ? { branchId } : {}) },
          create,
        });
        summary.worldFirst[result] += 1;
      }
    } catch (error) {
      summary.worldFirst.error = error instanceof Error ? error.message : "World First pull failed";
    }
  } else {
    summary.worldFirst.error = "World First API is not configured.";
  }

  return summary;
}
