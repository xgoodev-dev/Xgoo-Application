/**
 * Follow-up reminders on enquiries: "call me on the 20th", "check back in 1–2 weeks".
 * One active follow-up per enquiry, stored on booking_requests. Setting a new one
 * (or snoozing) replaces the date and clears the done mark.
 */
import { and, asc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { bookingRequests, type BookingRequest } from "@shared/schema";
import { db } from "./db";

let columnsReady: Promise<void> | null = null;

/** Idempotent: adds the follow-up columns if the live DB doesn't have them yet. */
export function ensureEnquiryFollowUpColumns(): Promise<void> {
  if (!columnsReady) {
    columnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_at timestamptz;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_all_day boolean NOT NULL DEFAULT false;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_note varchar(500);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_set_by_name varchar(160);
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_set_at timestamptz;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_done_at timestamptz;
        ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_done_by_name varchar(160);
        CREATE INDEX IF NOT EXISTS idx_booking_requests_follow_up
          ON booking_requests (office_id, follow_up_at)
          WHERE follow_up_at IS NOT NULL AND follow_up_done_at IS NULL;
      `);
    })().catch((error) => {
      columnsReady = null;
      throw error;
    });
  }
  return columnsReady;
}

export const followUpInputSchema = z.object({
  /** ISO instant. For a date-only follow-up the client sends 10:00 local time on that day. */
  at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Pick a follow-up date"),
  allDay: z.boolean().optional().default(false),
  note: z.string().trim().max(500).nullable().optional(),
});
export type FollowUpInput = z.infer<typeof followUpInputSchema>;

export const followUpDoneSchema = z.object({
  outcome: z.string().trim().max(1000).nullable().optional(),
});

export function actorName(req: any): string {
  const actor = req?.hubActor as { name?: string } | undefined;
  const meta = req?.user?.user_metadata as { firstName?: string; full_name?: string } | undefined;
  return (actor?.name || meta?.firstName || meta?.full_name || req?.user?.email || "Staff").slice(0, 160);
}

export async function setEnquiryFollowUp(
  request: BookingRequest,
  input: FollowUpInput,
  byName: string,
): Promise<BookingRequest> {
  await ensureEnquiryFollowUpColumns();
  const at = new Date(input.at);
  const maxAhead = Date.now() + 2 * 366 * 86400_000;
  if (at.getTime() > maxAhead) throw new Error("Pick a date within the next two years");
  const [updated] = await db
    .update(bookingRequests)
    .set({
      followUpAt: at,
      followUpAllDay: Boolean(input.allDay),
      followUpNote: input.note?.trim() || null,
      followUpSetByName: byName,
      followUpSetAt: new Date(),
      followUpDoneAt: null,
      followUpDoneByName: null,
    })
    .where(and(eq(bookingRequests.id, request.id), eq(bookingRequests.officeId, request.officeId)))
    .returning();
  return updated;
}

export async function completeEnquiryFollowUp(
  request: BookingRequest,
  byName: string,
  outcome?: string | null,
): Promise<BookingRequest> {
  await ensureEnquiryFollowUpColumns();
  const patch: Partial<typeof bookingRequests.$inferInsert> = {
    followUpDoneAt: new Date(),
    followUpDoneByName: byName,
  };
  const text = outcome?.trim();
  if (text) {
    const stamp = new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
    const line = `[${stamp} · ${byName}] Follow-up: ${text}`;
    patch.staffNotes = request.staffNotes ? `${request.staffNotes}\n${line}` : line;
  }
  const [updated] = await db
    .update(bookingRequests)
    .set(patch)
    .where(and(eq(bookingRequests.id, request.id), eq(bookingRequests.officeId, request.officeId)))
    .returning();
  return updated;
}

export async function clearEnquiryFollowUp(request: BookingRequest): Promise<BookingRequest> {
  await ensureEnquiryFollowUpColumns();
  const [updated] = await db
    .update(bookingRequests)
    .set({
      followUpAt: null,
      followUpAllDay: false,
      followUpNote: null,
      followUpDoneAt: null,
      followUpDoneByName: null,
    })
    .where(and(eq(bookingRequests.id, request.id), eq(bookingRequests.officeId, request.officeId)))
    .returning();
  return updated;
}

export type EnquiryFollowUpItem = {
  id: string;
  branchId: string | null;
  requestNumber: string;
  xgooOrderId: string | null;
  senderName: string;
  senderPhone: string;
  senderCity: string | null;
  receiverCity: string | null;
  destinationCountry: string | null;
  shipmentType: string;
  status: string;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  followUpAt: Date | null;
  followUpAllDay: boolean;
  followUpNote: string | null;
  followUpSetByName: string | null;
};

/**
 * Open follow-ups (not done) for an office; `branchId` as in resolveHubDataScope:
 * undefined = every store, null = none (login without a store), string = that store.
 */
export async function listEnquiryFollowUps(
  officeId: string,
  branchId: string | null | undefined,
): Promise<EnquiryFollowUpItem[]> {
  await ensureEnquiryFollowUpColumns();
  if (branchId === null) return [];
  const conditions: SQL[] = [
    eq(bookingRequests.officeId, officeId),
    isNotNull(bookingRequests.followUpAt),
    isNull(bookingRequests.followUpDoneAt),
  ];
  if (branchId) conditions.push(eq(bookingRequests.branchId, branchId));
  return db
    .select({
      id: bookingRequests.id,
      branchId: bookingRequests.branchId,
      requestNumber: bookingRequests.requestNumber,
      xgooOrderId: bookingRequests.xgooOrderId,
      senderName: bookingRequests.senderName,
      senderPhone: bookingRequests.senderPhone,
      senderCity: bookingRequests.senderCity,
      receiverCity: bookingRequests.receiverCity,
      destinationCountry: bookingRequests.destinationCountry,
      shipmentType: bookingRequests.shipmentType,
      status: bookingRequests.status,
      assignedStaffId: bookingRequests.assignedStaffId,
      assignedStaffName: bookingRequests.assignedStaffName,
      followUpAt: bookingRequests.followUpAt,
      followUpAllDay: bookingRequests.followUpAllDay,
      followUpNote: bookingRequests.followUpNote,
      followUpSetByName: bookingRequests.followUpSetByName,
    })
    .from(bookingRequests)
    .where(and(...conditions))
    .orderBy(asc(bookingRequests.followUpAt))
    .limit(500);
}
