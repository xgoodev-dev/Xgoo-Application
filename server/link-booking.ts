import type { Express, NextFunction, Response } from "express";
import { sql } from "drizzle-orm";
import type { BookingRequest, Branch, Shipment } from "@shared/schema";
import { buildCustomerTracking } from "@shared/customer-tracking";
import {
  bookingIntakeSchema,
  customerPickupStage,
  customerPickupStatusLabel,
  distanceMeters,
  type BookingIntake,
  type CustomerBookingStatus,
  type LinkCollectionMode,
} from "@shared/link-booking";
import { db } from "./db";
import { getOpenShift } from "./pickup-fuel";
import { storage } from "./storage";

/**
 * Customer booking link support:
 * - booking_request_intake: where the customer was when they booked, drop-in vs pickup,
 *   and business details (booking_requests has no columns for these).
 * - GET /api/customer/bookings/:id/status: booking + pickup + shipment status for the customer.
 * - GET /api/public/office/:slug/link-booking/stores: stores with coordinates for drop-in.
 */

let intakeTableReady: Promise<void> | null = null;

export function ensureBookingIntakeTable() {
  if (!intakeTableReady) {
    intakeTableReady = db
      .execute(sql`
        CREATE TABLE IF NOT EXISTS booking_request_intake (
          booking_request_id varchar PRIMARY KEY REFERENCES booking_requests(id) ON DELETE CASCADE,
          collection_mode varchar(20),
          sender_type varchar(20),
          company_name varchar(255),
          gst_number varchar(20),
          customer_lat decimal(10, 7),
          customer_lng decimal(10, 7),
          customer_accuracy_m integer,
          customer_location_source varchar(10),
          customer_location_label text,
          customer_location_at timestamp,
          distance_to_store_m integer,
          store_branch_id varchar,
          created_at timestamp DEFAULT now()
        )
      `)
      .then(() => undefined)
      .catch((error) => {
        intakeTableReady = null;
        throw error;
      });
  }
  return intakeTableReady;
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Reads `intake` from a booking POST body. Never throws: bad intake must not block a booking. */
export function readBookingIntake(body: unknown) {
  const raw = (body as { intake?: unknown } | null)?.intake;
  if (!raw || typeof raw !== "object") return null;
  const parsed = bookingIntakeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Saves intake after the booking request exists. Errors are logged, not thrown. */
export async function saveBookingIntake(
  request: Pick<BookingRequest, "id" | "branchId">,
  body: unknown,
  fallbackMode: LinkCollectionMode,
) {
  const intake = readBookingIntake(body);
  if (!intake) return;
  try {
    await ensureBookingIntakeTable();
    const storeId = intake.storeBranchId || request.branchId || null;
    let distance: number | null = null;
    if (storeId && intake.customerLat !== null && intake.customerLng !== null) {
      const store = await storage.getBranch(storeId);
      const storeLat = num(store?.lat);
      const storeLng = num(store?.lng);
      if (storeLat !== null && storeLng !== null) {
        distance = distanceMeters(
          { lat: intake.customerLat, lng: intake.customerLng },
          { lat: storeLat, lng: storeLng },
        );
      }
    }
    const hasLocation = intake.customerLat !== null && intake.customerLng !== null;
    await db.execute(sql`
      INSERT INTO booking_request_intake (
        booking_request_id, collection_mode, sender_type, company_name, gst_number,
        customer_lat, customer_lng, customer_accuracy_m, customer_location_source,
        customer_location_label, customer_location_at, distance_to_store_m, store_branch_id
      ) VALUES (
        ${request.id},
        ${intake.collectionMode || fallbackMode},
        ${intake.senderType || null},
        ${intake.companyName?.trim() || null},
        ${intake.gstNumber?.trim().toUpperCase() || null},
        ${hasLocation ? String(intake.customerLat) : null},
        ${hasLocation ? String(intake.customerLng) : null},
        ${hasLocation ? intake.customerAccuracyM : null},
        ${hasLocation ? intake.customerLocationSource || "gps" : null},
        ${hasLocation ? intake.customerLocationLabel || null : null},
        ${hasLocation ? new Date() : null},
        ${distance},
        ${storeId}
      )
      ON CONFLICT (booking_request_id) DO NOTHING
    `);
  } catch (error) {
    console.error("Booking intake save failed:", error);
  }
}

type IntakeRow = {
  booking_request_id: string;
  collection_mode: string | null;
  sender_type: string | null;
  company_name: string | null;
  gst_number: string | null;
  customer_lat: string | null;
  customer_lng: string | null;
  customer_accuracy_m: number | null;
  customer_location_source: string | null;
  customer_location_label: string | null;
  customer_location_at: Date | string | null;
  distance_to_store_m: number | null;
  store_branch_id: string | null;
};

function presentIntake(row: IntakeRow): BookingIntake {
  return {
    collectionMode:
      row.collection_mode === "store_drop" || row.collection_mode === "doorstep_pickup"
        ? row.collection_mode
        : null,
    senderType: row.sender_type === "business" ? "business" : row.sender_type === "individual" ? "individual" : null,
    companyName: row.company_name,
    gstNumber: row.gst_number,
    customerLat: num(row.customer_lat),
    customerLng: num(row.customer_lng),
    customerAccuracyM: row.customer_accuracy_m,
    customerLocationSource:
      row.customer_location_source === "manual" ? "manual" : row.customer_location_source === "gps" ? "gps" : null,
    customerLocationLabel: row.customer_location_label,
    customerLocationAt: iso(row.customer_location_at),
    distanceToStoreM: row.distance_to_store_m,
    storeBranchId: row.store_branch_id,
  };
}

export async function getBookingIntakes(ids: string[]): Promise<Map<string, BookingIntake>> {
  const out = new Map<string, BookingIntake>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return out;
  try {
    await ensureBookingIntakeTable();
    const result = await db.execute(sql`
      SELECT * FROM booking_request_intake
      WHERE booking_request_id IN (${sql.join(unique.map((id) => sql`${id}`), sql`, `)})
    `);
    for (const row of result.rows as unknown as IntakeRow[]) {
      out.set(row.booking_request_id, presentIntake(row));
    }
  } catch (error) {
    console.error("Booking intake read failed:", error);
  }
  return out;
}

function isDropInRequest(request: BookingRequest, intake?: BookingIntake) {
  if (intake?.collectionMode) return intake.collectionMode === "store_drop";
  return request.source === "hub_counter_drop";
}

function presentStore(store: Branch | undefined | null): CustomerBookingStatus["store"] {
  if (!store) return null;
  return {
    id: store.id,
    name: store.name,
    address: [store.address, store.city, store.pincode].filter(Boolean).join(", ") || null,
    phone: store.phone ?? null,
    lat: num(store.lat),
    lng: num(store.lng),
  };
}

async function buildCustomerBookingStatus(request: BookingRequest): Promise<CustomerBookingStatus> {
  const intake = (await getBookingIntakes([request.id])).get(request.id);
  const dropIn = isDropInRequest(request, intake);
  const shipment: Shipment | undefined = await storage.getShipmentForBookingRequest(request);
  const storeId = intake?.storeBranchId || request.branchId;
  const store = storeId ? await storage.getBranch(storeId) : undefined;

  let pickup: CustomerBookingStatus["pickup"] = null;
  if (!dropIn) {
    const job = await storage.getPickupJobByBookingRequest(request.id).catch(() => undefined);
    let partner: NonNullable<CustomerBookingStatus["pickup"]>["partner"] = null;
    if (job?.partnerId && job.status !== "declined" && job.status !== "cancelled") {
      const row = await storage.getPickupPartner(job.partnerId);
      if (row) {
        // Live position only while the partner is heading over — not after pickup.
        const showLive = job.status === "accepted" || job.status === "en_route" || job.status === "assigned";
        const shift = showLive ? await getOpenShift(row.id).catch(() => undefined) : undefined;
        partner = {
          name: row.name,
          phone: row.phone || null,
          lat: shift ? num(shift.lastLat) : null,
          lng: shift ? num(shift.lastLng) : null,
          lastFixAt: shift ? iso(shift.lastFixAt) : null,
        };
      }
    }
    const status = job?.status || "unassigned";
    pickup = {
      status,
      statusLabel: customerPickupStatusLabel(job ? status : null),
      stage: customerPickupStage(status),
      assignedAt: iso(job?.assignedAt),
      enRouteAt: iso(job?.enRouteAt),
      arrivedAt: iso(job?.arrivedAt),
      pickedUpAt: iso(job?.packedAt || job?.quoteAcceptedAt || job?.completedAt),
      partner,
    };
  }

  const tracking = buildCustomerTracking(
    {
      status: request.status,
      createdAt: request.createdAt ?? new Date(),
      reviewedAt: request.reviewedAt,
      pickupLocationName: request.pickupLocationName,
      senderCity: request.senderCity,
      senderState: request.senderState,
      senderAddress: request.senderAddress,
      receiverCity: request.receiverCity,
      receiverState: request.receiverState,
      receiverAddress: request.receiverAddress,
    },
    shipment
      ? {
          status: shipment.status,
          bookedAt: shipment.bookedAt,
          pickedUpAt: shipment.pickedUpAt,
          deliveredAt: shipment.deliveredAt,
          senderCity: shipment.senderCity,
          senderState: shipment.senderState,
          senderAddress: shipment.senderAddress,
          receiverCity: shipment.receiverCity,
          receiverState: shipment.receiverState,
          receiverAddress: shipment.receiverAddress,
          bookingNumber: shipment.bookingNumber,
          // Customers only ever see the XGoo booking ID.
          awbNumber: null,
        }
      : null,
  );

  return {
    request: {
      id: request.id,
      requestNumber: request.requestNumber,
      status: request.status,
      createdAt: iso(request.createdAt),
      senderName: request.senderName,
      senderAddress: request.senderAddress,
      senderCity: request.senderCity ?? null,
      receiverName: request.receiverName,
      receiverAddress: request.receiverAddress,
      receiverCity: request.receiverCity ?? null,
      weight: request.weight ?? null,
      numberOfPieces: request.numberOfPieces ?? null,
      contentDescription: request.contentDescription ?? null,
      serviceType: request.serviceType ?? null,
      pickupDate: request.pickupDate ?? null,
      pickupTimeSlot: request.pickupTimeSlot ?? null,
      pickupLat: num(request.pickupLat),
      pickupLng: num(request.pickupLng),
      pickupLocationName: request.pickupLocationName ?? null,
    },
    collectionMode: dropIn ? "store_drop" : "doorstep_pickup",
    store: presentStore(store),
    pickup,
    shipment: shipment
      ? {
          id: shipment.id,
          bookingNumber: shipment.bookingNumber,
          status: shipment.status,
          bookedAt: iso(shipment.bookedAt),
          deliveredAt: iso(shipment.deliveredAt),
        }
      : null,
    tracking,
  };
}

type CustomerAuthMiddleware = (req: any, res: Response, next: NextFunction) => unknown;
type OwnershipCheck = (
  request: BookingRequest,
  user: { id: string; officeId: string; phone?: string | null },
) => boolean;

export function registerLinkBookingRoutes(
  app: Express,
  deps: { isCustomerAuthenticated: CustomerAuthMiddleware; customerOwnsBookingRequest: OwnershipCheck },
) {
  app.get(
    "/api/customer/bookings/:id/status",
    deps.isCustomerAuthenticated,
    async (req: any, res) => {
      try {
        const request =
          (await storage.getBookingRequest(req.params.id)) ||
          (await storage.getBookingRequestByShipmentId(req.params.id));
        if (!request || !deps.customerOwnsBookingRequest(request, req.customerUser)) {
          return res.status(404).json({ message: "Booking not found" });
        }
        res.json(await buildCustomerBookingStatus(request));
      } catch (error) {
        console.error("Error loading customer booking status:", error);
        res.status(500).json({ message: "Could not load booking status" });
      }
    },
  );

  app.get("/api/public/office/:slug/link-booking/stores", async (req, res) => {
    try {
      const office = await storage.getOfficeBySlug(req.params.slug);
      if (!office) return res.status(404).json({ message: "Office not found" });
      const stores = await storage.getBranchesByOffice(office.id);
      res.json(
        stores
          .filter((store) => store.isActive !== false)
          .map((store) => presentStore(store)),
      );
    } catch (error) {
      console.error("Error loading stores for booking link:", error);
      res.status(500).json({ message: "Could not load stores" });
    }
  });
}

/** Adds `intake` to Hub booking-request rows. */
export async function withBookingIntake<T extends { id: string }>(rows: T[]) {
  const intakes = await getBookingIntakes(rows.map((row) => row.id));
  return rows.map((row) => ({ ...row, intake: intakes.get(row.id) ?? null }));
}

