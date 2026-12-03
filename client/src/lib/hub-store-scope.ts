import type { DashboardStatsPayload } from "@shared/analytics-date-range";
import { resolveAnalyticsDateRange } from "@shared/analytics-date-range";

export function scopeHubRecords<T extends { branchId?: string | null }>(
  rows: T[] | undefined,
  options: { isCommandWorkspace: boolean; branchId: string | null },
): T[] {
  if (!rows?.length) return [];
  if (options.isCommandWorkspace) return rows;
  if (!options.branchId) return [];
  return rows.filter((row) => row.branchId === options.branchId);
}

export function emptyHubDashboardStats(): DashboardStatsPayload {
  const range = resolveAnalyticsDateRange("this_month");
  return {
    period: {
      from: range.from,
      to: range.to,
      bookings: 0,
      revenue: "0",
      avgBookingValue: "0",
      delivered: 0,
      inTransit: 0,
    },
    compare: {
      from: range.from,
      to: range.to,
      bookings: 0,
      revenue: "0",
    },
    todayBookings: 0,
    todayRevenue: "0",
    pendingPayments: "0",
    pendingBookingRequests: 0,
    todayBookingRequests: 0,
    statusCounts: {
      booked: 0,
      picked_up: 0,
      in_transit: 0,
      delivered: 0,
      cancelled: 0,
    },
    byShipmentType: [],
    byImportSource: [],
    byPartner: [],
  };
}
