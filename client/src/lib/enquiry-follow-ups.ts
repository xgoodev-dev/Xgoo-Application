import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, differenceInCalendarDays, format, isToday, isTomorrow, startOfDay } from "date-fns";
import type { BookingRequest } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useHubStaff } from "@/hooks/use-hub-staff";

export const FOLLOW_UPS_KEY = ["/api/enquiry-follow-ups"];

/** One open follow-up, as GET /api/enquiry-follow-ups returns it. */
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
  followUpAt: string;
  followUpAllDay: boolean;
  followUpNote: string | null;
  followUpSetByName: string | null;
};

/** The follow-up fields of an enquiry (list row, detail sheet or follow-up item). */
export type FollowUpFields = {
  id: string;
  requestNumber: string;
  xgooOrderId?: string | null;
  senderName: string;
  senderPhone?: string | null;
  followUpAt?: string | Date | null;
  followUpAllDay?: boolean | null;
  followUpNote?: string | null;
  followUpDoneAt?: string | Date | null;
};

export type FollowUpBucket = "overdue" | "today" | "upcoming";

/** Date-only follow-ups are stored at this local time, so they come due at the start of the working day. */
export const ALL_DAY_HOUR = 10;

export function hasOpenFollowUp(r: Pick<FollowUpFields, "followUpAt" | "followUpDoneAt">): boolean {
  return Boolean(r.followUpAt) && !r.followUpDoneAt;
}

export function followUpBucket(at: string | Date, now = new Date()): FollowUpBucket {
  const due = new Date(at);
  if (due.getTime() <= now.getTime()) {
    return isToday(due) ? "today" : "overdue";
  }
  return isToday(due) ? "today" : "upcoming";
}

/** Due now: the time has passed (today or earlier). */
export function isFollowUpDue(at: string | Date, now = new Date()): boolean {
  return new Date(at).getTime() <= now.getTime();
}

export function formatFollowUpWhen(at: string | Date, allDay?: boolean | null, now = new Date()): string {
  const d = new Date(at);
  const time = allDay ? "" : `, ${format(d, "h:mm a")}`;
  if (isToday(d)) return `Today${time}`;
  if (isTomorrow(d)) return `Tomorrow${time}`;
  const days = differenceInCalendarDays(startOfDay(d), startOfDay(now));
  if (days === -1) return `Yesterday${time}`;
  if (days < 0) return `${format(d, "d MMM")}${time} · ${-days} days ago`;
  if (days < 7) return `${format(d, "EEE d MMM")}${time}`;
  return `${format(d, d.getFullYear() === now.getFullYear() ? "d MMM" : "d MMM yyyy")}${time}`;
}

export function telHref(phone?: string | null): string | null {
  const raw = (phone || "").trim();
  if (!raw || raw === "-") return null;
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length < 6) return null;
  return `tel:${digits}`;
}

/** Quick snooze / reschedule choices, relative to now. */
export const SNOOZE_OPTIONS: Array<{ label: string; at: () => { at: Date; allDay: boolean } }> = [
  { label: "In 1 hour", at: () => ({ at: new Date(Date.now() + 60 * 60_000), allDay: false }) },
  { label: "In 3 hours", at: () => ({ at: new Date(Date.now() + 3 * 60 * 60_000), allDay: false }) },
  { label: "Tomorrow morning", at: () => ({ at: atLocalHour(addDays(new Date(), 1), ALL_DAY_HOUR), allDay: true }) },
  { label: "In 3 days", at: () => ({ at: atLocalHour(addDays(new Date(), 3), ALL_DAY_HOUR), allDay: true }) },
  { label: "Next week", at: () => ({ at: atLocalHour(addDays(new Date(), 7), ALL_DAY_HOUR), allDay: true }) },
  { label: "In 2 weeks", at: () => ({ at: atLocalHour(addDays(new Date(), 14), ALL_DAY_HOUR), allDay: true }) },
];

export function atLocalHour(day: Date, hour: number, minute = 0): Date {
  const d = new Date(day);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/** Open follow-ups for this office / store; polled so alerts fire while the Hub is open. */
export function useEnquiryFollowUps() {
  const { can } = useHubStaff();
  const allowed = can("enquiries");
  const query = useQuery<EnquiryFollowUpItem[]>({
    queryKey: FOLLOW_UPS_KEY,
    enabled: allowed,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  const items = allowed ? query.data || [] : [];
  return { ...query, items, allowed };
}

/** Count of follow-ups due now (overdue + today's whose time has come). */
export function useDueFollowUpCount(now: Date = new Date()): number {
  const { items } = useEnquiryFollowUps();
  return useMemo(
    () => items.filter((item) => isFollowUpDue(item.followUpAt, now)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, Math.floor(now.getTime() / 30_000)],
  );
}

type SetVars = { id: string; at: Date; allDay: boolean; note?: string | null };

/** Set / snooze / done / remove, keeping the follow-ups list and enquiry list fresh. */
export function useFollowUpActions() {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: FOLLOW_UPS_KEY });
    void queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
  };
  const setFollowUp = useMutation({
    mutationFn: async ({ id, at, allDay, note }: SetVars) => {
      const res = await apiRequest("PUT", `/api/booking-requests/${id}/follow-up`, {
        at: at.toISOString(),
        allDay,
        ...(note !== undefined ? { note } : {}),
      });
      return (await res.json()) as BookingRequest;
    },
    onSuccess: refresh,
  });
  const markDone = useMutation({
    mutationFn: async ({ id, outcome }: { id: string; outcome?: string | null }) => {
      const res = await apiRequest("POST", `/api/booking-requests/${id}/follow-up/done`, { outcome: outcome || null });
      return (await res.json()) as BookingRequest;
    },
    onSuccess: refresh,
  });
  const clear = useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const res = await apiRequest("DELETE", `/api/booking-requests/${id}/follow-up`);
      return (await res.json()) as BookingRequest;
    },
    onSuccess: refresh,
  });
  return { setFollowUp, markDone, clear };
}

/** Error text from apiRequest ("400: {json}" or "400: text"). */
export function errorMessage(error: unknown, fallback: string): string {
  const raw = (error as Error)?.message || "";
  const body = raw.replace(/^\d{3}:\s*/, "");
  try {
    const parsed = JSON.parse(body) as { message?: string };
    if (parsed.message) return parsed.message;
  } catch {
    // not JSON
  }
  return body || fallback;
}
