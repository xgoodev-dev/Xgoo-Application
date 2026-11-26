export function scopeHubRecords<T extends { branchId?: string | null }>(
  rows: T[] | undefined,
  options: { isCommandWorkspace: boolean; branchId: string | null },
): T[] {
  if (!rows?.length) return [];
  if (options.isCommandWorkspace) return rows;
  if (!options.branchId) return [];
  return rows.filter((row) => row.branchId === options.branchId);
}

export function emptyHubDashboardStats() {
  return {
    todayBookings: 0,
    todayRevenue: "0",
    pendingPayments: "0",
    monthlyBookings: 0,
    monthlyRevenue: "0",
    pendingBookingRequests: 0,
    todayBookingRequests: 0,
    statusCounts: {
      booked: 0,
      picked_up: 0,
      in_transit: 0,
      delivered: 0,
    },
  };
}
