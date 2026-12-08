import { z } from "zod";

/**
 * Customer booking link (counter QR, shared /book link, XGoo Go web).
 * Extra facts captured by the linear flow that booking_requests has no columns for.
 */

export const LINK_COLLECTION_MODES = ["store_drop", "doorstep_pickup"] as const;
export type LinkCollectionMode = (typeof LINK_COLLECTION_MODES)[number];

export const LINK_SENDER_TYPES = ["individual", "business"] as const;
export type LinkSenderType = (typeof LINK_SENDER_TYPES)[number];

/** Within this distance of the store we treat the customer as "in the store". */
export const IN_STORE_RADIUS_M = 150;

const optionalCoord = z
  .union([z.number(), z.string()])
  .optional()
  .nullable()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) && n !== 0 ? n : null;
  });

export const bookingIntakeSchema = z.object({
  collectionMode: z.enum(LINK_COLLECTION_MODES).optional().nullable(),
  senderType: z.enum(LINK_SENDER_TYPES).optional().nullable(),
  companyName: z.string().trim().max(255).optional().nullable(),
  gstNumber: z.string().trim().max(20).optional().nullable(),
  customerLat: optionalCoord,
  customerLng: optionalCoord,
  customerAccuracyM: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((value) => {
      if (value === null || value === undefined || value === "") return null;
      const n = Math.round(Number(value));
      return Number.isFinite(n) && n >= 0 ? n : null;
    }),
  customerLocationSource: z.enum(["gps", "manual"]).optional().nullable(),
  customerLocationLabel: z.string().trim().max(500).optional().nullable(),
  storeBranchId: z.string().trim().max(80).optional().nullable(),
});

export type BookingIntakeInput = z.infer<typeof bookingIntakeSchema>;

export type BookingIntake = {
  collectionMode: LinkCollectionMode | null;
  senderType: LinkSenderType | null;
  companyName: string | null;
  gstNumber: string | null;
  customerLat: number | null;
  customerLng: number | null;
  customerAccuracyM: number | null;
  customerLocationSource: "gps" | "manual" | null;
  customerLocationLabel: string | null;
  customerLocationAt: string | null;
  distanceToStoreM: number | null;
  storeBranchId: string | null;
};

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.max(1, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

/** Short Hub-facing line: "In store (40 m)" / "3.2 km from XGoo Kondapur". */
export function describeCustomerWhereabouts(
  intake: Pick<BookingIntake, "distanceToStoreM" | "customerLat" | "customerLng" | "customerLocationSource">,
  storeName?: string | null,
): string {
  if (intake.customerLat === null || intake.customerLng === null) return "Location not shared";
  const manual = intake.customerLocationSource === "manual" ? " (set by hand)" : "";
  if (intake.distanceToStoreM === null) return `Location shared${manual}`;
  if (intake.distanceToStoreM <= IN_STORE_RADIUS_M) {
    return `In store (${formatDistance(intake.distanceToStoreM)})${manual}`;
  }
  return `${formatDistance(intake.distanceToStoreM)} from ${storeName || "the store"}${manual}`;
}

/** Customer-facing pickup progress, in order. */
export const CUSTOMER_PICKUP_STAGES = [
  { key: "scheduled", label: "Pickup scheduled" },
  { key: "assigned", label: "Pickup partner assigned" },
  { key: "en_route", label: "On the way to you" },
  { key: "arrived", label: "Arrived at your address" },
  { key: "picked_up", label: "Parcel picked up" },
] as const;

export type CustomerPickupStageKey = (typeof CUSTOMER_PICKUP_STAGES)[number]["key"];

export function customerPickupStage(jobStatus: string | null | undefined): CustomerPickupStageKey {
  switch (jobStatus) {
    case "assigned":
    case "accepted":
      return "assigned";
    case "en_route":
      return "en_route";
    case "arrived":
    case "inspected":
    case "quote_sent":
      return "arrived";
    case "quote_accepted":
    case "packed":
    case "at_hub":
    case "awb_created":
    case "completed":
      return "picked_up";
    default:
      return "scheduled";
  }
}

export function customerPickupStatusLabel(jobStatus: string | null | undefined): string {
  switch (jobStatus) {
    case "unassigned":
    case null:
    case undefined:
      return "Finding a pickup partner";
    case "assigned":
      return "Pickup partner assigned";
    case "accepted":
      return "Pickup partner confirmed";
    case "en_route":
      return "Pickup partner is on the way";
    case "arrived":
      return "Pickup partner has arrived";
    case "inspected":
      return "Parcel checked";
    case "quote_sent":
      return "Price sent — please accept it";
    case "quote_accepted":
      return "Price accepted";
    case "packed":
      return "Parcel packed";
    case "at_hub":
      return "Parcel reached the store";
    case "awb_created":
    case "completed":
      return "Picked up — shipment created";
    case "declined":
      return "Pickup partner declined — reassigning";
    case "cancelled":
      return "Pickup cancelled";
    default:
      return "Pickup in progress";
  }
}

/** Status payload for GET /api/customer/bookings/:id/status. */
export type CustomerBookingStatus = {
  request: {
    id: string;
    requestNumber: string;
    status: string;
    createdAt: string | null;
    senderName: string;
    senderAddress: string;
    senderCity: string | null;
    receiverName: string;
    receiverAddress: string;
    receiverCity: string | null;
    weight: string | null;
    numberOfPieces: number | null;
    contentDescription: string | null;
    serviceType: string | null;
    pickupDate: string | null;
    pickupTimeSlot: string | null;
    pickupLat: number | null;
    pickupLng: number | null;
    pickupLocationName: string | null;
  };
  collectionMode: LinkCollectionMode;
  store: { id: string; name: string; address: string | null; phone: string | null; lat: number | null; lng: number | null } | null;
  pickup: {
    status: string;
    statusLabel: string;
    stage: CustomerPickupStageKey;
    assignedAt: string | null;
    enRouteAt: string | null;
    arrivedAt: string | null;
    pickedUpAt: string | null;
    partner: {
      name: string;
      phone: string | null;
      lat: number | null;
      lng: number | null;
      lastFixAt: string | null;
    } | null;
  } | null;
  shipment: {
    id: string;
    bookingNumber: string;
    status: string;
    bookedAt: string | null;
    deliveredAt: string | null;
  } | null;
  tracking: {
    overallStatus: string;
    overallStatusLabel: string;
    currentLocation: string;
    currentStatusDetail: string;
    isDelivered: boolean;
    isRejected: boolean;
    steps: Array<{
      key: string;
      label: string;
      description: string;
      location: string | null;
      timestamp: string | null;
      state: "completed" | "current" | "upcoming";
    }>;
  };
};
