import "dotenv/config";
import fs from "fs";
import { and, eq, inArray } from "drizzle-orm";
import {
  bookingEvents,
  bookingJobs,
  bookingRequests,
  courierPartners,
  customers,
  invoices,
  payments,
  quotations,
  shipments,
} from "../shared/schema";
import { db } from "../server/db";

const officeId = process.env.OFFICE_ID || "35329240-859e-4d67-a256-53eb2b96cd58";
const apply = process.argv.includes("--apply");

function isFakeAwb(awb?: string | null) {
  const value = (awb || "").trim();
  if (!value) return false;
  if (/^(DT12345678|FX98765432|BD55555555|DT11111111)$/i.test(value)) return true;
  if (/^ABCD/i.test(value)) return true;
  return false;
}

function isDummyShipment(row: {
  importSource: string | null;
  isDemo: boolean | null;
  senderName: string;
  receiverName: string;
  awbNumber: string | null;
  externalAwb: string | null;
}) {
  if (row.importSource === "delhivery" || row.importSource === "world_first") return false;
  if (row.isDemo) return true;
  if (isFakeAwb(row.awbNumber) || isFakeAwb(row.externalAwb)) return true;
  const parties = `${row.senderName} ${row.receiverName}`.toLowerCase();
  return /xgoo test|world first test|walk-in customer|sharma electronics|abc traders|raj enterprises|xyz corporation|tech solutions|global tech|priya gupta|vikram gupta|quick delivery/.test(
    parties,
  );
}

async function main() {
  const all = await db
    .select({
      id: shipments.id,
      bookingNumber: shipments.bookingNumber,
      importSource: shipments.importSource,
      isDemo: shipments.isDemo,
      senderName: shipments.senderName,
      receiverName: shipments.receiverName,
      awbNumber: shipments.awbNumber,
      externalAwb: shipments.externalAwb,
      partner: shipments.courierPartnerId,
    })
    .from(shipments)
    .where(eq(shipments.officeId, officeId));

  const dummy = all.filter(isDummyShipment);
  const keep = all.filter((row) => !isDummyShipment(row));
  const demoBr = await db
    .select({ num: bookingRequests.requestNumber, sender: bookingRequests.senderName })
    .from(bookingRequests)
    .where(and(eq(bookingRequests.officeId, officeId), eq(bookingRequests.isDemo, true)));
  const demoCust = await db
    .select({ name: customers.name })
    .from(customers)
    .where(and(eq(customers.officeId, officeId), eq(customers.isDemo, true)));
  const demoQuotes = await db
    .select({ id: quotations.id })
    .from(quotations)
    .where(and(eq(quotations.officeId, officeId), eq(quotations.isDemo, true)));
  const demoPartners = await db
    .select({ id: courierPartners.id, code: courierPartners.code, name: courierPartners.name })
    .from(courierPartners)
    .where(and(eq(courierPartners.officeId, officeId), eq(courierPartners.isDemo, true)));
  const usedPartners = new Set(keep.map((row) => row.partner).filter(Boolean));

  const preview = {
    deleteShipments: dummy.map((row) => ({
      bookingNumber: row.bookingNumber,
      isDemo: row.isDemo,
      awb: row.externalAwb || row.awbNumber,
      sender: row.senderName,
      receiver: row.receiverName,
    })),
    keepBySource: keep.reduce<Record<string, number>>((acc, row) => {
      const key = row.importSource || "null";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {}),
    keepHub: keep
      .filter((row) => row.importSource === "hub")
      .map((row) => ({
        bookingNumber: row.bookingNumber,
        awb: row.externalAwb || row.awbNumber,
        sender: row.senderName,
      })),
    demoBookingRequests: demoBr,
    demoCustomers: demoCust.map((row) => row.name),
    demoQuotations: demoQuotes.length,
    demoPartners: demoPartners.map((partner) => ({
      code: partner.code,
      name: partner.name,
      action: usedPartners.has(partner.id) ? "KEEP_UNMARK_DEMO" : "DELETE",
    })),
  };

  fs.writeFileSync("tmp-dummy-preview.json", JSON.stringify(preview, null, 2));
  console.log(
    JSON.stringify(
      {
        mode: apply ? "apply" : "preview",
        deleteShipments: preview.deleteShipments.length,
        keepShipments: keep.length,
        keepBySource: preview.keepBySource,
        demoBookingRequests: demoBr.length,
        demoCustomers: demoCust.length,
        demoQuotations: demoQuotes.length,
        demoPartners: preview.demoPartners,
      },
      null,
      2,
    ),
  );

  if (!apply) {
    console.log("Preview only. Re-run with --apply to delete.");
    return;
  }

  const ids = dummy.map((row) => row.id);
  if (ids.length) {
    const jobs = await db
      .select({ id: bookingJobs.id })
      .from(bookingJobs)
      .where(inArray(bookingJobs.shipmentId, ids));
    const jobIds = jobs.map((job) => job.id);
    if (jobIds.length) {
      await db.delete(bookingEvents).where(inArray(bookingEvents.jobId, jobIds));
    }
    await db.delete(bookingEvents).where(inArray(bookingEvents.shipmentId, ids));
    await db.delete(bookingJobs).where(inArray(bookingJobs.shipmentId, ids));
    await db.delete(payments).where(inArray(payments.shipmentId, ids));
    await db.delete(invoices).where(inArray(invoices.shipmentId, ids));
    await db
      .update(bookingRequests)
      .set({ convertedShipmentId: null })
      .where(inArray(bookingRequests.convertedShipmentId, ids));
    await db.delete(shipments).where(inArray(shipments.id, ids));
  }

  await db
    .delete(bookingRequests)
    .where(and(eq(bookingRequests.officeId, officeId), eq(bookingRequests.isDemo, true)));
  await db
    .delete(quotations)
    .where(and(eq(quotations.officeId, officeId), eq(quotations.isDemo, true)));
  await db
    .delete(customers)
    .where(and(eq(customers.officeId, officeId), eq(customers.isDemo, true)));

  for (const partner of demoPartners) {
    if (usedPartners.has(partner.id)) {
      await db
        .update(courierPartners)
        .set({ isDemo: false, updatedAt: new Date() })
        .where(eq(courierPartners.id, partner.id));
    } else {
      await db.delete(courierPartners).where(eq(courierPartners.id, partner.id));
    }
  }

  const remaining = await db
    .select({ importSource: shipments.importSource })
    .from(shipments)
    .where(eq(shipments.officeId, officeId));
  console.log(
    JSON.stringify(
      {
        remaining: remaining.length,
        bySource: remaining.reduce<Record<string, number>>((acc, row) => {
          const key = row.importSource || "null";
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        }, {}),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
