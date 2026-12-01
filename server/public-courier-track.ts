import { getDelhiveryConfigFromEnv, trackDelhiveryShipment } from "./integrations/delhivery";
import { searchDelhiveryOneShipment, trackDelhiveryOneAwb } from "./integrations/delhivery-one-mcp";
import { getWorldFirstConfigFromEnv, trackWorldFirstShipment } from "./integrations/world-first";
import type { CourierScanEvent } from "@shared/customer-tracking";

export type LiveCourierTrack = {
  courier: "delhivery" | "world-first";
  courierName: string;
  awb: string;
  status: string;
  origin: string | null;
  destination: string | null;
  orderNumber: string | null;
  scans: CourierScanEvent[];
};

function looksLikeXgooRef(query: string) {
  return /^(BR|XG)/i.test(query.trim());
}

function looksNumericAwb(query: string) {
  return /^\d{8,}$/.test(query.trim());
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function toLiveDelhivery(input: {
  awb: string;
  status: string;
  origin: string | null;
  destination: string | null;
  orderNumber: string | null;
  scans: CourierScanEvent[];
}): LiveCourierTrack | null {
  if (!input.awb && !input.status && input.scans.length === 0) return null;
  return {
    courier: "delhivery",
    courierName: "Delhivery",
    awb: input.awb,
    status: input.status,
    origin: input.origin,
    destination: input.destination,
    orderNumber: input.orderNumber,
    scans: input.scans,
  };
}

async function tryDelhivery(query: string): Promise<LiveCourierTrack | null> {
  const rest = getDelhiveryConfigFromEnv();
  if (rest) {
    try {
      const tracking = await trackDelhiveryShipment(rest, query);
      const live = toLiveDelhivery({
        awb: tracking.waybill,
        status: tracking.status,
        origin: tracking.origin,
        destination: tracking.destination,
        orderNumber: tracking.orderNumber,
        scans: tracking.scans,
      });
      if (live) return live;
    } catch {
      /* fall through to Delhivery One */
    }
  }
  try {
    const found = await searchDelhiveryOneShipment(query);
    const awb = found?.awb || (/^\d{11,}$/.test(query) ? query : "");
    const history = awb ? await trackDelhiveryOneAwb(awb) : null;
    const live = toLiveDelhivery({
      awb: history?.awb || found?.awb || awb,
      status: history?.status || found?.status || "",
      origin: history?.origin || found?.origin || null,
      destination: history?.destination || found?.destination || null,
      orderNumber: history?.orderNumber || found?.orderNumber || query,
      scans: history?.scans?.length ? history.scans : found?.scans || [],
    });
    if (live) return live;
  } catch {
    return null;
  }
  return null;
}

async function tryWorldFirst(query: string): Promise<LiveCourierTrack | null> {
  const config = getWorldFirstConfigFromEnv();
  if (!config) return null;
  try {
    const tracking = await trackWorldFirstShipment(config, query);
    if (!tracking.status && tracking.scans.length === 0) return null;
    return {
      courier: "world-first",
      courierName: "World First",
      awb: tracking.awb,
      status: tracking.status,
      origin: tracking.origin,
      destination: tracking.destination,
      orderNumber: null,
      scans: tracking.scans,
    };
  } catch {
    return null;
  }
}

export async function lookupConnectedCourierTracking(
  query: string,
  hint?: "delhivery" | "world-first" | null,
): Promise<LiveCourierTrack | null> {
  const q = query.trim();
  if (q.length < 6) return null;
  if (!hint && looksLikeXgooRef(q) && !looksNumericAwb(q)) return null;

  const probes: Array<() => Promise<LiveCourierTrack | null>> =
    hint === "world-first"
      ? [() => tryWorldFirst(q), () => tryDelhivery(q)]
      : hint === "delhivery" || looksNumericAwb(q)
        ? [() => tryDelhivery(q), () => tryWorldFirst(q)]
        : [() => tryWorldFirst(q), () => tryDelhivery(q)];

  for (const probe of probes) {
    try {
      const hit = await withTimeout(probe(), 20_000);
      if (hit) return hit;
    } catch {
      /* try the next connected courier */
    }
  }
  return null;
}
