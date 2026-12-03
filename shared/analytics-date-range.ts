/** Shared Hub dashboard / reports date presets and analytics filters. */

export const ANALYTICS_DATE_PRESETS = [
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "this_year",
  "last_7_days",
  "last_30_days",
  "custom",
] as const;

export type AnalyticsDatePreset = (typeof ANALYTICS_DATE_PRESETS)[number];

export const ANALYTICS_DATE_PRESET_LABELS: Record<AnalyticsDatePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  this_month: "This month",
  this_year: "This year",
  last_7_days: "Last 7 days",
  last_30_days: "Last 30 days",
  custom: "Custom",
};

export const ANALYTICS_SHIPMENT_TYPES = ["domestic", "international"] as const;
export type AnalyticsShipmentType = (typeof ANALYTICS_SHIPMENT_TYPES)[number];

export const ANALYTICS_IMPORT_SOURCES = ["hub", "delhivery", "world_first"] as const;
export type AnalyticsImportSource = (typeof ANALYTICS_IMPORT_SOURCES)[number];

export interface AnalyticsDateRange {
  from: string;
  to: string;
}

export interface AnalyticsQueryFilters {
  from: string;
  to: string;
  partnerId?: string | null;
  shipmentType?: AnalyticsShipmentType | null;
  importSource?: AnalyticsImportSource | null;
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

/** Local calendar date as YYYY-MM-DD. */
export function formatAnalyticsDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function startOfLocalDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

export function endOfLocalDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(23, 59, 59, 999);
  return out;
}

function startOfWeekMonday(d: Date): Date {
  const out = startOfLocalDay(d);
  const day = out.getDay(); // 0 Sun … 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  out.setDate(out.getDate() + diff);
  return out;
}

function startOfYear(d: Date): Date {
  return new Date(d.getFullYear(), 0, 1, 0, 0, 0, 0);
}

function endOfYear(d: Date): Date {
  return new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999);
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function parseAnalyticsDatePreset(value: string | null | undefined): AnalyticsDatePreset {
  const v = (value || "").trim();
  if ((ANALYTICS_DATE_PRESETS as readonly string[]).includes(v)) {
    return v as AnalyticsDatePreset;
  }
  // Legacy reports keys
  if (v === "last_7") return "last_7_days";
  if (v === "last_30") return "last_30_days";
  return "this_month";
}

export function resolveAnalyticsDateRange(
  preset: AnalyticsDatePreset,
  options?: { now?: Date; customFrom?: string | null; customTo?: string | null },
): AnalyticsDateRange {
  const now = options?.now ? new Date(options.now) : new Date();
  const today = startOfLocalDay(now);

  switch (preset) {
    case "today":
      return { from: formatAnalyticsDate(today), to: formatAnalyticsDate(today) };
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { from: formatAnalyticsDate(y), to: formatAnalyticsDate(y) };
    }
    case "this_week":
      return {
        from: formatAnalyticsDate(startOfWeekMonday(today)),
        to: formatAnalyticsDate(today),
      };
    case "this_month":
      return {
        from: formatAnalyticsDate(startOfMonth(today)),
        to: formatAnalyticsDate(today),
      };
    case "this_year":
      return {
        from: formatAnalyticsDate(startOfYear(today)),
        to: formatAnalyticsDate(today),
      };
    case "last_7_days": {
      const from = new Date(today);
      from.setDate(from.getDate() - 6);
      return { from: formatAnalyticsDate(from), to: formatAnalyticsDate(today) };
    }
    case "last_30_days": {
      const from = new Date(today);
      from.setDate(from.getDate() - 29);
      return { from: formatAnalyticsDate(from), to: formatAnalyticsDate(today) };
    }
    case "custom": {
      const from = (options?.customFrom || "").trim();
      const to = (options?.customTo || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
        return from <= to ? { from, to } : { from: to, to: from };
      }
      // Fall back to this month if custom dates incomplete
      return {
        from: formatAnalyticsDate(startOfMonth(today)),
        to: formatAnalyticsDate(today),
      };
    }
    default: {
      const exhaustive: never = preset;
      return exhaustive;
    }
  }
}

/** Inclusive day span between YYYY-MM-DD bounds. */
export function analyticsRangeDayCount(from: string, to: string): number {
  const a = startOfLocalDay(new Date(`${from}T00:00:00`));
  const b = startOfLocalDay(new Date(`${to}T00:00:00`));
  const ms = b.getTime() - a.getTime();
  return Math.max(1, Math.floor(ms / 86_400_000) + 1);
}

/** Prior window of the same length ending the day before `from`. */
export function priorAnalyticsDateRange(from: string, to: string): AnalyticsDateRange {
  const days = analyticsRangeDayCount(from, to);
  const fromDate = startOfLocalDay(new Date(`${from}T00:00:00`));
  const priorTo = new Date(fromDate);
  priorTo.setDate(priorTo.getDate() - 1);
  const priorFrom = new Date(priorTo);
  priorFrom.setDate(priorFrom.getDate() - (days - 1));
  return {
    from: formatAnalyticsDate(priorFrom),
    to: formatAnalyticsDate(priorTo),
  };
}

export function formatAnalyticsRangeLabel(from: string, to: string): string {
  const fmt = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };
  if (from === to) return fmt(from);
  return `${fmt(from)} – ${fmt(to)}`;
}

export function buildAnalyticsQueryString(filters: AnalyticsQueryFilters): string {
  const params = new URLSearchParams();
  params.set("from", filters.from);
  params.set("to", filters.to);
  if (filters.partnerId) params.set("partnerId", filters.partnerId);
  if (filters.shipmentType) params.set("shipmentType", filters.shipmentType);
  if (filters.importSource) params.set("importSource", filters.importSource);
  return params.toString();
}

export type DashboardMetricSplit = {
  key: string;
  label: string;
  bookings: number;
  revenue: string;
};

export type DashboardStatsPayload = {
  period: {
    from: string;
    to: string;
    bookings: number;
    revenue: string;
    avgBookingValue: string;
    delivered: number;
    inTransit: number;
  };
  compare: {
    from: string;
    to: string;
    bookings: number;
    revenue: string;
  };
  todayBookings: number;
  todayRevenue: string;
  pendingPayments: string;
  pendingBookingRequests: number;
  todayBookingRequests: number;
  statusCounts: Record<string, number>;
  byShipmentType: DashboardMetricSplit[];
  byImportSource: DashboardMetricSplit[];
  byPartner: Array<{
    partnerId: string;
    partnerName: string;
    bookings: number;
    revenue: string;
  }>;
};
