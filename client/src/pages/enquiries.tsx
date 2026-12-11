import { EmptyState, PageHeader, PageShell, StatTile } from "@/components/layout/hub-page";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { ConfirmationBadge, EnquiryFollowUp } from "@/components/enquiries/EnquiryFollowUp";
import { EnquiryFollowUpReminderCard, FollowUpChip, FollowUpDialog } from "@/components/enquiries/FollowUpReminder";
import { FollowUpsPanel } from "@/components/enquiries/FollowUpsPanel";
import { hasOpenFollowUp, isFollowUpDue, useEnquiryFollowUps } from "@/lib/enquiry-follow-ups";
import type { Branch } from "@shared/schema";
import { useLocation, useSearch } from "wouter";
import { format, formatDistanceToNowStrict } from "date-fns";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Bike,
  CalendarClock,
  CheckCircle,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Inbox,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Package,
  Phone,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  Truck,
  UserRound,
  X,
  XCircle,
  Store,
  Megaphone,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { quotationForEnquiry, type EnquiryWithQuote } from "@/lib/enquiry-quote";
import { bookingRequestToNewBookingHref, isCustomerBookingOrder } from "@/lib/booking-orders";
import {
  DATE_PRESET_LABELS,
  DateRangeFilter,
  defaultDateFilter,
  matchesDateFilter,
  type DateFilterValue,
} from "@/components/date-range-filter";
import type { BookingRequest, PickupPartner, Quotation } from "@shared/schema";

type EnquiryRow = EnquiryWithQuote;

type EnquiryChannel = "go" | "website" | "walkin" | "call" | "whatsapp" | "pro" | "meta" | "other";

type EnquiryStatus = "pending" | "reviewed" | "approved" | "rejected" | "converted";

const STATUS_ORDER: EnquiryStatus[] = ["pending", "reviewed", "approved", "converted", "rejected"];

const statusColors: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  reviewed: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30",
  approved: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  rejected: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
  converted: "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/30",
};

const statusLabels: Record<string, string> = {
  pending: "Pending",
  reviewed: "Reviewed",
  approved: "Approved",
  rejected: "Rejected",
  converted: "Converted",
};

const statusTones: Record<EnquiryStatus, "warning" | "primary" | "success" | "danger" | "default"> = {
  pending: "warning",
  reviewed: "primary",
  approved: "success",
  converted: "default",
  rejected: "danger",
};

const quoteStatusLabels: Record<string, string> = {
  draft: "Draft",
  sent: "Waiting for customer",
  accepted: "Customer approved",
  rejected: "Customer declined",
  expired: "Expired",
};

function formatQuoteAmount(amount: string | number) {
  const value = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(value)) return `₹${amount}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

const pickupJobLabels: Record<string, string> = {
  unassigned: "Needs partner",
  assigned: "Assigned",
  accepted: "Accepted",
  en_route: "En route",
  arrived: "Arrived",
  inspected: "Inspected",
  quote_sent: "Quote sent",
  quote_accepted: "Quote accepted",
  packed: "Packed",
  at_hub: "At XGoo store",
  awb_created: "AWB created",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

const sourceLabels: Record<string, string> = {
  mobile_android: "XGoo Go (Android)",
  mobile_ios: "XGoo Go (iOS)",
  mobile_app: "XGoo Go",
  whatsapp: "WhatsApp",
  in_store: "Walk-in",
  phone: "Call",
  partner_api: "Partner API",
  customer_portal: "XGoo Go / Pro",
  website: "Website",
  hub_qr: "Hub counter",
  hub_kiosk: "Bot Assistant",
  staff_portal: "Walk-in",
  api: "API",
  legacy: "Legacy",
  b2b_daily: "XGoo Pro",
  meta_ads: "Meta Ads",
};

const channelLabels: Record<EnquiryChannel, string> = {
  go: "XGoo Go",
  website: "Website",
  walkin: "Walk-in",
  call: "Call",
  whatsapp: "WhatsApp",
  pro: "XGoo Pro",
  meta: "Meta Ads",
  other: "Other",
};

function enquiryChannel(request: BookingRequest): EnquiryChannel {
  switch (request.source) {
    case "mobile_android":
    case "mobile_ios":
    case "mobile_app":
    case "customer_portal":
      return "go";
    case "website":
      return "website";
    case "in_store":
    case "staff_portal":
    case "hub_qr":
    case "hub_kiosk":
      return "walkin";
    case "phone":
      return "call";
    case "whatsapp":
      return "whatsapp";
    case "b2b_daily":
      return "pro";
    case "meta_ads":
      return "meta";
    case "legacy":
      return request.customerUserId ? "go" : "other";
    case "partner_api":
    case "api":
      return "other";
    default:
      return "other";
  }
}

function enquirySourceLabel(request: BookingRequest) {
  if (request.source === "legacy" && request.customerUserId) {
    return "XGoo Go / Pro";
  }
  return sourceLabels[request.source] || channelLabels[enquiryChannel(request)];
}

function assignablePartners(partners: PickupPartner[], enquiry: EnquiryRow) {
  return partners.filter(
    (partner) =>
      partner.status === "active" &&
      (!enquiry.branchId || !partner.branchId || partner.branchId === enquiry.branchId),
  );
}

function querySearchTerm(searchString: string): string {
  const raw = searchString.startsWith("?") ? searchString.slice(1) : searchString;
  return new URLSearchParams(raw).get("q")?.trim() || "";
}

function queryParam(searchString: string, key: string): string {
  const raw = searchString.startsWith("?") ? searchString.slice(1) : searchString;
  return new URLSearchParams(raw).get(key)?.trim() || "";
}

function receivedLabel(date: string | Date | null | undefined) {
  if (!date) return { primary: "—", secondary: "" };
  const value = new Date(date);
  return {
    primary: format(value, "dd MMM yyyy, HH:mm"),
    secondary: `${formatDistanceToNowStrict(value)} ago`,
  };
}

function joinAddress(parts: Array<string | null | undefined>) {
  return parts.filter((part) => part && String(part).trim()).join(", ");
}

type Assignee = { type: string; id: string; name: string; role?: string | null; branchId?: string | null };

function AssigneeLine({ name }: { name?: string | null }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", name ? "text-foreground/80" : "text-muted-foreground")}>
      <UserCheck className="h-3 w-3" />
      {name || "Unassigned"}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        statusColors[status] || "bg-muted text-muted-foreground",
      )}
    >
      {statusLabels[status] || status}
    </span>
  );
}

function ChannelBadge({ request }: { request: BookingRequest }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium text-foreground/80",
        request.source === "b2b_daily" && "border-primary/40 bg-primary/5 text-primary",
        request.source === "meta_ads" && "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
      )}
    >
      {enquirySourceLabel(request)}
    </span>
  );
}

const canAssign = (request: EnquiryRow) => request.status !== "converted" && request.status !== "rejected";

export default function EnquiriesPage() {
  const searchString = useSearch();
  const [search, setSearch] = useState(() =>
    querySearchTerm(typeof window !== "undefined" ? window.location.search : ""),
  );
  const [statusFilter, setStatusFilter] = useState<EnquiryStatus | "all">("all");
  const [channelFilter, setChannelFilter] = useState<EnquiryChannel | "all">("all");
  const [hubFilter, setHubFilter] = useState<string>("all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const { active: activeStaff } = useHubStaff();
  const { isCommandWorkspace } = useStaffAccess();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(() => defaultDateFilter());
  const [selectedRequest, setSelectedRequest] = useState<EnquiryRow | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<EnquiryRow | null>(null);
  const [pendingOpenId, setPendingOpenId] = useState(() =>
    queryParam(typeof window !== "undefined" ? window.location.search : "", "open"),
  );
  const view: "list" | "follow-ups" = queryParam(searchString, "view") === "follow-ups" ? "follow-ups" : "list";
  const { items: followUps } = useEnquiryFollowUps();
  const dueFollowUpCount = followUps.filter((item) => isFollowUpDue(item.followUpAt)).length;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  useEffect(() => {
    const q = querySearchTerm(searchString);
    if (q) setSearch(q);
    const open = queryParam(searchString, "open");
    if (open) setPendingOpenId(open);
  }, [searchString]);

  const { data: pickupPartners = [] } = useQuery<PickupPartner[]>({
    queryKey: ["/api/pickup-partners"],
  });
  const { data: quotations = [] } = useQuery<Quotation[]>({
    queryKey: ["/api/quotations"],
  });
  const { data: hubs = [] } = useQuery<Branch[]>({
    queryKey: ["/api/branches"],
    enabled: isCommandWorkspace,
  });
  const hubNames = useMemo(() => new Map(hubs.map((hub) => [hub.id, hub.name])), [hubs]);
  const { data: assigneeData } = useQuery<{ staff: Assignee[]; partners: Assignee[] }>({
    queryKey: ["/api/hub-staff/assignees"],
  });
  const staffAssignees = assigneeData?.staff || [];

  const { data: bookingRequests, isLoading, isFetching, refetch } = useQuery<EnquiryRow[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    refetchInterval: 15_000,
  });

  const enquiryRows = useMemo(
    () =>
      (bookingRequests || [])
        .filter((request) => !isCustomerBookingOrder(request))
        .map((request) => ({
          ...request,
          quotation: quotationForEnquiry(request, quotations),
        })),
    [bookingRequests, quotations],
  );

  useEffect(() => {
    if (!selectedRequest) return;
    const next = enquiryRows.find((request) => request.id === selectedRequest.id);
    if (!next) return;
    if (
      next.status !== selectedRequest.status ||
      next.pickupJob?.partnerId !== selectedRequest.pickupJob?.partnerId ||
      next.pickupJob?.status !== selectedRequest.pickupJob?.status ||
      next.quotation?.status !== selectedRequest.quotation?.status ||
      next.quotation?.totalAmount !== selectedRequest.quotation?.totalAmount ||
      next.confirmationStatus !== selectedRequest.confirmationStatus ||
      String(next.followUpAt ?? "") !== String(selectedRequest.followUpAt ?? "") ||
      String(next.followUpDoneAt ?? "") !== String(selectedRequest.followUpDoneAt ?? "") ||
      next.followUpNote !== selectedRequest.followUpNote
    ) {
      setSelectedRequest(next);
    }
  }, [enquiryRows, selectedRequest]);

  // Drop selections that no longer exist (deleted elsewhere / refetched).
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const ids = new Set(enquiryRows.map((row) => row.id));
    const kept = Array.from(selectedIds).filter((id) => ids.has(id));
    if (kept.length !== selectedIds.size) setSelectedIds(new Set(kept));
  }, [enquiryRows, selectedIds]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return apiRequest("PATCH", `/api/booking-requests/${id}/status`, { status });
    },
    onSuccess: (_, variables) => {
      const statusMsg = variables.status === "approved" ? "approved" : "rejected";
      toast({
        title: "Enquiry updated",
        description: `This enquiry has been ${statusMsg}.`,
      });
      invalidate();
      setIsDialogOpen(false);
      setSelectedRequest(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Could not update enquiry",
        description: error.message || "Failed to update status",
        variant: "destructive",
      });
    },
  });

  const reassignMutation = useMutation({
    mutationFn: async ({ id, partnerId }: { id: string; partnerId?: string }) =>
      apiRequest("POST", `/api/booking-requests/${id}/assign-partner`, partnerId ? { partnerId } : {}),
    onSuccess: () => {
      toast({ title: "Pickup partner assigned", description: "This enquiry is now with the selected partner." });
      invalidate();
    },
    onError: (error: Error) =>
      toast({ title: "Could not assign partner", description: error.message, variant: "destructive" }),
  });

  const bulkStatusMutation = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: EnquiryStatus }) => {
      const results = await Promise.allSettled(
        ids.map((id) => apiRequest("PATCH", `/api/booking-requests/${id}/status`, { status })),
      );
      return { ok: results.filter((r) => r.status === "fulfilled").length, total: ids.length, status };
    },
    onSuccess: ({ ok, total, status }) => {
      invalidate();
      setSelectedIds(new Set());
      toast({
        title: `Marked ${ok} enquir${ok === 1 ? "y" : "ies"} as ${statusLabels[status].toLowerCase()}`,
        description: ok < total ? `${total - ok} could not be updated.` : undefined,
        variant: ok < total ? "destructive" : undefined,
      });
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async ({ ids, partnerId }: { ids: string[]; partnerId?: string }) => {
      const results = await Promise.allSettled(
        ids.map((id) =>
          apiRequest("POST", `/api/booking-requests/${id}/assign-partner`, partnerId ? { partnerId } : {}),
        ),
      );
      return { ok: results.filter((r) => r.status === "fulfilled").length, total: ids.length };
    },
    onSuccess: ({ ok, total }) => {
      invalidate();
      setSelectedIds(new Set());
      toast({
        title: `Pickup partner set on ${ok} enquir${ok === 1 ? "y" : "ies"}`,
        description: ok < total ? `${total - ok} could not be updated.` : undefined,
        variant: ok < total ? "destructive" : undefined,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await apiRequest("POST", "/api/booking-requests/bulk-delete", { ids });
      return (await res.json()) as { deleted: number; requested: number };
    },
    onSuccess: (result, ids) => {
      setPendingDeleteIds(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      if (selectedRequest && ids.includes(selectedRequest.id)) {
        setIsDialogOpen(false);
        setSelectedRequest(null);
      }
      invalidate();
      toast({
        title: "Enquiries deleted",
        description: `Removed ${result.deleted} enquir${result.deleted === 1 ? "y" : "ies"}.`,
      });
    },
    onError: (error: Error) =>
      toast({ title: "Could not delete enquiries", description: error.message, variant: "destructive" }),
  });

  const moveHubMutation = useMutation({
    mutationFn: async ({ ids, branchId }: { ids: string[]; branchId: string | null }) => {
      const res = await apiRequest("POST", "/api/booking-requests/assign-hub", { ids, branchId });
      return { ...((await res.json()) as { updated: number }), branchId };
    },
    onSuccess: ({ updated, branchId }) => {
      invalidate();
      setSelectedIds(new Set());
      toast({
        title: `Moved ${updated} enquir${updated === 1 ? "y" : "ies"}`,
        description: branchId ? `Now with ${hubNames.get(branchId) || "the Hub"}.` : "Now visible in XGoo Command only.",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Could not move enquiries", description: error.message, variant: "destructive" }),
  });

  const assignStaffMutation = useMutation({
    mutationFn: async ({ ids, staffId }: { ids: string[]; staffId: string | null }) => {
      const res = await apiRequest("POST", "/api/booking-requests/assign-staff", { ids, staffId });
      return (await res.json()) as { updated: number; name: string | null };
    },
    onSuccess: (result, variables) => {
      invalidate();
      if (variables.ids.length > 1) setSelectedIds(new Set());
      setSelectedRequest((prev) =>
        prev && variables.ids.includes(prev.id)
          ? { ...prev, assignedStaffId: variables.staffId, assignedStaffName: result.name, assignedAt: variables.staffId ? new Date() : null }
          : prev,
      );
      toast({
        title: result.name
          ? `Assigned ${result.updated} enquir${result.updated === 1 ? "y" : "ies"} to ${result.name}`
          : `Unassigned ${result.updated} enquir${result.updated === 1 ? "y" : "ies"}`,
      });
    },
    onError: (error: Error) =>
      toast({ title: "Could not assign", description: error.message, variant: "destructive" }),
  });

  const syncMetaMutation = useMutation({
    mutationFn: async () => {
      // Lead sheet first (the team's tracker), then Meta directly if a Page is connected.
      const [sheet, meta] = await Promise.allSettled([
        apiRequest("POST", "/api/meta/leads/sheet/sync", {}).then((r) => r.json() as Promise<{ created: number; summary: string }>),
        apiRequest("POST", "/api/meta/leads/sync", { sinceDays: 30 }).then((r) => r.json() as Promise<{ created: number; summary: string }>),
      ]);
      const ok = [sheet, meta].filter((r): r is PromiseFulfilledResult<{ created: number; summary: string }> => r.status === "fulfilled");
      if (!ok.length) throw (sheet as PromiseRejectedResult).reason as Error;
      return {
        created: ok.reduce((n, r) => n + (r.value.created || 0), 0),
        summary: [
          sheet.status === "fulfilled" ? `Sheet: ${sheet.value.summary}` : null,
          meta.status === "fulfilled" ? `Meta: ${meta.value.summary}` : null,
        ].filter(Boolean).join(" · "),
      };
    },
    onSuccess: (result) => {
      invalidate();
      toast({ title: result.created ? "Meta leads imported" : "No new Meta leads", description: result.summary });
    },
    onError: (error: Error) =>
      toast({
        title: "Meta lead sync failed",
        description: `${error.message} Set it up in Settings → Meta Leads.`.replace(/^\d+:\s*/, ""),
        variant: "destructive",
      }),
  });

  const handleViewDetails = (request: EnquiryRow) => {
    setSelectedRequest(request);
    setIsDialogOpen(true);
  };

  // /enquiries?open=<id> (from a follow-up reminder): open that enquiry once the list has loaded.
  useEffect(() => {
    if (!pendingOpenId || !bookingRequests) return;
    const row = enquiryRows.find((request) => request.id === pendingOpenId);
    setPendingOpenId("");
    navigate(view === "follow-ups" ? "/enquiries?view=follow-ups" : "/enquiries", { replace: true });
    if (row) {
      handleViewDetails(row);
    } else {
      toast({ title: "Enquiry not found", description: "It may have been deleted or moved to another Hub.", variant: "destructive" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpenId, bookingRequests, enquiryRows]);

  const setView = (next: "list" | "follow-ups") =>
    navigate(next === "follow-ups" ? "/enquiries?view=follow-ups" : "/enquiries");

  const handleApprove = (request: EnquiryRow) => {
    updateStatusMutation.mutate(
      { id: request.id, status: "approved" },
      {
        onSuccess: () => {
          navigate(bookingRequestToNewBookingHref(request));
        },
      },
    );
  };

  const handleReject = (request: BookingRequest) => {
    updateStatusMutation.mutate({ id: request.id, status: "rejected" });
  };

  // Date + channel + search narrow the set; the status tiles count within it.
  const scopedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enquiryRows.filter((request) => {
      const matchesSearch =
        q === "" ||
        request.requestNumber.toLowerCase().includes(q) ||
        request.xgooOrderId?.toLowerCase().includes(q) ||
        request.senderName.toLowerCase().includes(q) ||
        request.receiverName.toLowerCase().includes(q) ||
        request.senderPhone.includes(search.trim()) ||
        request.receiverPhone.includes(search.trim());
      const matchesChannel = channelFilter === "all" || enquiryChannel(request) === channelFilter;
      const matchesHub =
        !isCommandWorkspace ||
        hubFilter === "all" ||
        (hubFilter === "none" ? !request.branchId : request.branchId === hubFilter);
      const matchesAssignee =
        assigneeFilter === "all" ||
        (assigneeFilter === "none"
          ? !request.assignedStaffId
          : assigneeFilter === "mine"
            ? Boolean(activeStaff?.id) && request.assignedStaffId === activeStaff?.id
            : request.assignedStaffId === assigneeFilter);
      return (
        matchesSearch &&
        matchesChannel &&
        matchesHub &&
        matchesAssignee &&
        matchesDateFilter(dateFilter, request.createdAt)
      );
    });
  }, [enquiryRows, search, channelFilter, hubFilter, assigneeFilter, activeStaff?.id, isCommandWorkspace, dateFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of scopedRows) counts[row.status] = (counts[row.status] || 0) + 1;
    return counts;
  }, [scopedRows]);

  const filteredRequests = useMemo(
    () =>
      scopedRows
        .filter((request) => statusFilter === "all" || request.status === statusFilter)
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()),
    [scopedRows, statusFilter],
  );

  const hasFilters =
    search !== "" ||
    statusFilter !== "all" ||
    channelFilter !== "all" ||
    (isCommandWorkspace && hubFilter !== "all") ||
    assigneeFilter !== "all" ||
    dateFilter.preset !== "all";

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setChannelFilter("all");
    setHubFilter("all");
    setAssigneeFilter("all");
    setDateFilter(defaultDateFilter());
  };

  const selectedRows = enquiryRows.filter((row) => selectedIds.has(row.id));
  const allVisibleSelected =
    filteredRequests.length > 0 && filteredRequests.every((request) => selectedIds.has(request.id));
  const someVisibleSelected = filteredRequests.some((request) => selectedIds.has(request.id));

  const toggleOne = (id: string, checked: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const toggleAllVisible = (checked: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const request of filteredRequests) {
        if (checked) next.add(request.id);
        else next.delete(request.id);
      }
      return next;
    });

  const bulkBusy =
    bulkStatusMutation.isPending ||
    bulkAssignMutation.isPending ||
    moveHubMutation.isPending ||
    assignStaffMutation.isPending ||
    deleteMutation.isPending;
  const bulkAssignableIds = selectedRows.filter(canAssign).map((row) => row.id);
  // Partners usable for every selected enquiry (store-matched).
  const bulkPartners = pickupPartners.filter(
    (partner) =>
      partner.status === "active" &&
      selectedRows.filter(canAssign).every((row) => !row.branchId || !partner.branchId || partner.branchId === row.branchId),
  );

  return (
    <PageShell>
      <PageHeader
        title="Enquiries"
        description={
          isCommandWorkspace
            ? "Every enquiry across all XGoo Hubs, including leads from Meta ads. Move leads to the Hub that should handle them."
            : "Every new enquiry from XGoo Go, the website, walk-in, call, WhatsApp, Meta ads and XGoo Pro. Open one to see the full details and assign a pickup partner."
        }
        titleTestId="text-page-title"
        actions={
          <div className="flex flex-wrap gap-2">
          {isCommandWorkspace ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => syncMetaMutation.mutate()}
              disabled={syncMetaMutation.isPending}
              data-testid="button-sync-meta-leads"
            >
              {syncMetaMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Megaphone className="mr-2 h-4 w-4" />}
              Sync leads
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
            disabled={isFetching}
            data-testid="button-refresh-enquiries"
          >
            {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
          </div>
        }
      />

      <div className="inline-flex w-full rounded-lg border bg-card p-1 sm:w-auto" role="tablist" data-testid="tabs-enquiries-view">
        <button
          type="button"
          role="tab"
          aria-selected={view === "list"}
          onClick={() => setView("list")}
          className={cn(
            "flex-1 rounded-md px-4 py-1.5 text-sm font-medium transition-colors sm:flex-none",
            view === "list" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
          data-testid="tab-enquiries-list"
        >
          All enquiries
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "follow-ups"}
          onClick={() => setView("follow-ups")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors sm:flex-none",
            view === "follow-ups" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
          data-testid="tab-enquiries-follow-ups"
        >
          <CalendarClock className="h-4 w-4" />
          Follow-ups
          {followUps.length ? (
            <span
              className={cn(
                "inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-xs font-bold tabular-nums",
                dueFollowUpCount > 0
                  ? "bg-red-600 text-white"
                  : view === "follow-ups"
                    ? "bg-white/25"
                    : "bg-muted text-foreground",
              )}
              title={dueFollowUpCount > 0 ? `${dueFollowUpCount} due now` : `${followUps.length} scheduled`}
            >
              {dueFollowUpCount > 0 ? dueFollowUpCount : followUps.length}
            </span>
          ) : null}
        </button>
      </div>

      {view === "follow-ups" ? (
        <FollowUpsPanel
          onOpenEnquiry={(id) => {
            const row = enquiryRows.find((request) => request.id === id);
            if (row) handleViewDetails(row);
            else setPendingOpenId(id);
          }}
        />
      ) : (
      <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatTile
          label="All enquiries"
          value={scopedRows.length}
          hint={DATE_PRESET_LABELS[dateFilter.preset]}
          icon={Inbox}
          loading={isLoading}
          onClick={() => setStatusFilter("all")}
          active={statusFilter === "all"}
          testId="tile-enquiries-all"
        />
        {STATUS_ORDER.map((status) => (
          <StatTile
            key={status}
            label={statusLabels[status]}
            value={statusCounts[status] || 0}
            tone={statusTones[status]}
            loading={isLoading}
            onClick={() => setStatusFilter(statusFilter === status ? "all" : status)}
            active={statusFilter === status}
            testId={`tile-enquiries-${status}`}
          />
        ))}
      </div>

      <Card className="rounded-xl">
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <div className="relative col-span-2 min-w-0 sm:min-w-[260px] sm:flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search XGoo ID, enquiry #, sender, receiver, phone..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
                data-testid="input-search-enquiries"
              />
            </div>
            <DateRangeFilter value={dateFilter} onChange={setDateFilter} />
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as EnquiryStatus | "all")}>
              <SelectTrigger className="w-full sm:w-[140px]" data-testid="select-status-filter">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All status</SelectItem>
                {STATUS_ORDER.map((status) => (
                  <SelectItem key={status} value={status}>
                    {statusLabels[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={channelFilter}
              onValueChange={(value) => setChannelFilter(value as EnquiryChannel | "all")}
            >
              <SelectTrigger className="w-full sm:w-[150px]" data-testid="select-channel-filter">
                <SelectValue placeholder="Channel" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All channels</SelectItem>
                <SelectItem value="go">XGoo Go</SelectItem>
                <SelectItem value="website">Website</SelectItem>
                <SelectItem value="walkin">Walk-in</SelectItem>
                <SelectItem value="call">Call</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="pro">XGoo Pro</SelectItem>
                <SelectItem value="meta">Meta Ads</SelectItem>
              </SelectContent>
            </Select>
            {isCommandWorkspace ? (
              <Select value={hubFilter} onValueChange={setHubFilter}>
                <SelectTrigger className="w-full sm:w-[170px]" data-testid="select-hub-filter">
                  <SelectValue placeholder="Hub" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Hubs</SelectItem>
                  <SelectItem value="none">Not assigned to a Hub</SelectItem>
                  {hubs.map((hub) => (
                    <SelectItem key={hub.id} value={hub.id}>
                      {hub.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {staffAssignees.length || activeStaff ? (
              <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
                <SelectTrigger className="w-full sm:w-[170px]" data-testid="select-assignee-filter">
                  <SelectValue placeholder="Assigned to" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Anyone</SelectItem>
                  {activeStaff ? <SelectItem value="mine">Assigned to me</SelectItem> : null}
                  <SelectItem value="none">Not assigned</SelectItem>
                  {staffAssignees.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                className="w-full text-muted-foreground sm:w-auto"
                onClick={clearFilters}
                data-testid="button-clear-enquiry-filters"
              >
                <X className="mr-1.5 h-4 w-4" />
                Clear
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {selectedIds.size > 0 ? (
        <div
          className="sticky top-2 z-20 flex flex-col gap-2 rounded-xl border border-primary/30 bg-orange-50/95 px-3 py-2.5 shadow-sm backdrop-blur dark:bg-orange-500/15 sm:flex-row sm:items-center sm:gap-3 sm:px-4"
          data-testid="bar-enquiry-selection"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {selectedIds.size} selected
            </span>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-1 text-muted-foreground"
              onClick={() => setSelectedIds(new Set())}
              data-testid="button-clear-enquiry-selection"
            >
              Clear
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="bg-card" disabled={bulkBusy} data-testid="button-bulk-status-enquiries">
                  {bulkStatusMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-1.5 h-4 w-4" />}
                  Change status
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Mark selected as</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {(["pending", "reviewed", "approved", "rejected"] as const).map((status) => (
                  <DropdownMenuItem
                    key={status}
                    onClick={() => bulkStatusMutation.mutate({ ids: Array.from(selectedIds), status })}
                    data-testid={`button-bulk-status-${status}`}
                  >
                    <span className={cn("mr-2 h-2 w-2 rounded-full", {
                      "bg-amber-500": status === "pending",
                      "bg-blue-500": status === "reviewed",
                      "bg-emerald-500": status === "approved",
                      "bg-rose-500": status === "rejected",
                    })} />
                    {statusLabels[status]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-card"
                  disabled={bulkBusy || bulkAssignableIds.length === 0}
                  data-testid="button-bulk-assign-enquiries"
                >
                  {bulkAssignMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Bike className="mr-1.5 h-4 w-4" />}
                  Assign partner
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                <DropdownMenuLabel>
                  Pickup partner for {bulkAssignableIds.length} enquir{bulkAssignableIds.length === 1 ? "y" : "ies"}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => bulkAssignMutation.mutate({ ids: bulkAssignableIds })}>
                  Unassigned — auto-assign if available
                </DropdownMenuItem>
                {bulkPartners.map((partner) => (
                  <DropdownMenuItem
                    key={partner.id}
                    onClick={() => bulkAssignMutation.mutate({ ids: bulkAssignableIds, partnerId: partner.id })}
                  >
                    {partner.name}
                    <span className="ml-auto pl-3 text-xs text-muted-foreground">{partner.phone}</span>
                  </DropdownMenuItem>
                ))}
                {bulkPartners.length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">No active partner covers all selected stores.</p>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
            {staffAssignees.length ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="bg-card" disabled={bulkBusy} data-testid="button-bulk-assign-staff">
                    {assignStaffMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UserCheck className="mr-1.5 h-4 w-4" />}
                    Assign to staff
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                  <DropdownMenuLabel>Who follows up {selectedIds.size} enquir{selectedIds.size === 1 ? "y" : "ies"}?</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {staffAssignees.map((person) => (
                    <DropdownMenuItem
                      key={person.id}
                      onClick={() => assignStaffMutation.mutate({ ids: Array.from(selectedIds), staffId: person.id })}
                    >
                      {person.name}
                      <span className="ml-auto pl-3 text-xs text-muted-foreground">{person.role}</span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => assignStaffMutation.mutate({ ids: Array.from(selectedIds), staffId: null })}>
                    Remove assignment
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {isCommandWorkspace ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="bg-card" disabled={bulkBusy} data-testid="button-bulk-move-hub">
                    {moveHubMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Store className="mr-1.5 h-4 w-4" />}
                    Move to Hub
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                  <DropdownMenuLabel>Send {selectedIds.size} enquir{selectedIds.size === 1 ? "y" : "ies"} to</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {hubs.filter((hub) => hub.isActive !== false).map((hub) => (
                    <DropdownMenuItem
                      key={hub.id}
                      onClick={() => moveHubMutation.mutate({ ids: Array.from(selectedIds), branchId: hub.id })}
                    >
                      {hub.name}
                      {hub.city ? <span className="ml-auto pl-3 text-xs text-muted-foreground">{hub.city}</span> : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => moveHubMutation.mutate({ ids: Array.from(selectedIds), branchId: null })}>
                    XGoo Command only (no Hub)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button
              size="sm"
              variant="destructive"
              disabled={bulkBusy}
              onClick={() => setPendingDeleteIds(Array.from(selectedIds))}
              data-testid="button-bulk-delete-enquiries"
            >
              <Trash2 className="mr-1.5 h-4 w-4" />
              Delete
            </Button>
          </div>
        </div>
      ) : null}

      <Card className="overflow-hidden rounded-xl">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-6">
              {[...Array(5)].map((_, index) => (
                <div key={index} className="flex items-center gap-4">
                  <Skeleton className="h-10 w-10 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : filteredRequests.length > 0 ? (
            <>
              {/* Phones */}
              <div className="divide-y md:hidden">
                <label className="flex items-center gap-3 bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground">
                  <Checkbox
                    checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                    onCheckedChange={(checked) => toggleAllVisible(checked === true)}
                    aria-label="Select all enquiries"
                  />
                  Select all ({filteredRequests.length})
                </label>
                {filteredRequests.map((request) => {
                  const received = receivedLabel(request.createdAt);
                  const isChecked = selectedIds.has(request.id);
                  return (
                    <div
                      key={request.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleViewDetails(request)}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                          event.preventDefault();
                          handleViewDetails(request);
                        }
                      }}
                      className={cn("flex gap-3 px-4 py-3.5 active:bg-muted/50", isChecked && "bg-orange-50/60 dark:bg-orange-500/10")}
                      data-testid={`card-enquiry-${request.id}`}
                    >
                      <div className="pt-0.5" onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={(checked) => toggleOne(request.id, checked === true)}
                          aria-label={`Select enquiry ${request.requestNumber}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-mono text-sm font-semibold">
                              {request.xgooOrderId || request.requestNumber}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {enquirySourceLabel(request)}
                              {isCommandWorkspace ? ` · ${request.branchId ? hubNames.get(request.branchId) || "Hub" : "No Hub yet"}` : ""}
                              {request.assignedStaffName ? ` · ${request.assignedStaffName}` : ""}
                              {" · "}
                              {received.secondary || received.primary}
                            </p>
                          </div>
                          <StatusBadge status={request.status} />
                        </div>
                        <FollowUpChip enquiry={request} />
                        <div className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 truncate font-medium">{request.senderName}</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 truncate font-medium">{request.receiverName}</span>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {request.senderCity || "—"} → {request.receiverCity || request.destinationCountry || "—"}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <Bike className="h-3.5 w-3.5" />
                            {request.pickupJob?.partnerName || "Unassigned"}
                          </span>
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <FileText className="h-3.5 w-3.5" />
                            {request.quotation ? formatQuoteAmount(request.quotation.totalAmount) : "No quote"}
                          </span>
                        </div>
                        {request.status === "pending" ? (
                          <div className="flex gap-2 pt-1" onClick={(event) => event.stopPropagation()}>
                            <Button size="sm" className="h-8 flex-1" onClick={() => handleApprove(request)}>
                              <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 flex-1 text-destructive hover:text-destructive"
                              onClick={() => handleReject(request)}
                            >
                              <XCircle className="mr-1.5 h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet & desktop */}
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="w-10 pl-4">
                        <Checkbox
                          checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                          onCheckedChange={(checked) => toggleAllVisible(checked === true)}
                          aria-label="Select all enquiries"
                          data-testid="checkbox-select-all-enquiries"
                        />
                      </TableHead>
                      <TableHead>Enquiry</TableHead>
                      <TableHead>Route</TableHead>
                      <TableHead>Channel</TableHead>
                      <TableHead className="hidden xl:table-cell">Service</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden lg:table-cell">Pickup partner</TableHead>
                      <TableHead className="hidden lg:table-cell">Quote</TableHead>
                      <TableHead>Received</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRequests.map((request) => {
                      const received = receivedLabel(request.createdAt);
                      const isChecked = selectedIds.has(request.id);
                      return (
                        <TableRow
                          key={request.id}
                          className={cn("cursor-pointer", isChecked && "bg-orange-50/60 hover:bg-orange-50 dark:bg-orange-500/10")}
                          data-state={isChecked ? "selected" : undefined}
                          data-testid={`row-enquiry-${request.id}`}
                          onClick={() => handleViewDetails(request)}
                        >
                          <TableCell className="pl-4" onClick={(event) => event.stopPropagation()}>
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(checked) => toggleOne(request.id, checked === true)}
                              aria-label={`Select enquiry ${request.requestNumber}`}
                              data-testid={`checkbox-enquiry-${request.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-mono text-xs font-semibold">{request.xgooOrderId || "—"}</div>
                            <div className="text-xs text-muted-foreground">#{request.requestNumber}</div>
                          </TableCell>
                          <TableCell className="min-w-[220px] max-w-[320px]">
                            <div className="flex items-center gap-1.5 text-sm font-medium">
                              <span className="truncate">{request.senderName}</span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate">{request.receiverName}</span>
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {request.senderCity || "—"} → {request.receiverCity || request.destinationCountry || "—"}
                            </div>
                          </TableCell>
                          <TableCell>
                            <ChannelBadge request={request} />
                            {isCommandWorkspace ? (
                              <div
                                className={cn(
                                  "mt-1 truncate text-xs",
                                  request.branchId ? "text-muted-foreground" : "font-medium text-amber-600 dark:text-amber-400",
                                )}
                              >
                                {request.branchId ? hubNames.get(request.branchId) || "Hub" : "No Hub yet"}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="hidden xl:table-cell">
                            <div className="text-sm capitalize">{request.serviceType || "surface"}</div>
                            <div className="text-xs text-muted-foreground">
                              {request.shipmentType === "international" ? "International" : "Domestic"}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={request.status} />
                              <ConfirmationBadge status={request.confirmationStatus} />
                              <AssigneeLine name={request.assignedStaffName} />
                              <FollowUpChip enquiry={request} />
                            </div>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            {request.pickupJob ? (
                              <div>
                                <div className="text-sm font-medium">{request.pickupJob.partnerName || "Unassigned"}</div>
                                <div
                                  className={cn(
                                    "text-xs",
                                    request.pickupJob.status === "unassigned"
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-muted-foreground",
                                  )}
                                >
                                  {pickupJobLabels[request.pickupJob.status] || request.pickupJob.status}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            {request.quotation ? (
                              <div>
                                <div className="text-sm font-semibold tabular-nums">
                                  {formatQuoteAmount(request.quotation.totalAmount)}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {quoteStatusLabels[request.quotation.status] || request.quotation.status}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">Not sent</span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="text-sm">{received.primary}</div>
                            <div className="text-xs text-muted-foreground">{received.secondary}</div>
                          </TableCell>
                          <TableCell onClick={(event) => event.stopPropagation()}>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" data-testid={`button-actions-${request.id}`}>
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleViewDetails(request)}>
                                  <Eye className="mr-2 h-4 w-4" />
                                  View details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => setFollowUpTarget(request)}
                                  data-testid={`button-follow-up-enquiry-${request.id}`}
                                >
                                  <CalendarClock className="mr-2 h-4 w-4" />
                                  {hasOpenFollowUp(request) ? "Reschedule follow-up" : "Set follow-up"}
                                </DropdownMenuItem>
                                {request.status === "pending" && (
                                  <>
                                    <DropdownMenuItem onClick={() => handleApprove(request)}>
                                      <CheckCircle className="mr-2 h-4 w-4" />
                                      Approve & convert
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => handleReject(request)}>
                                      <XCircle className="mr-2 h-4 w-4" />
                                      Reject
                                    </DropdownMenuItem>
                                  </>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setPendingDeleteIds([request.id])}
                                  className="text-destructive focus:text-destructive"
                                  data-testid={`button-delete-enquiry-${request.id}`}
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="border-t px-4 py-2.5 text-xs text-muted-foreground">
                Showing {filteredRequests.length} of {enquiryRows.length} enquiries
              </div>
            </>
          ) : (
            <EmptyState
              icon={Inbox}
              title="No enquiries"
              description={
                hasFilters
                  ? "No enquiries match these filters"
                  : "Call and WhatsApp quotes appear here. Customer orders from Go, Pro, and In Store are under Bookings."
              }
            />
          )}
        </CardContent>
      </Card>
      </>
      )}

      <FollowUpDialog
        open={Boolean(followUpTarget)}
        onOpenChange={(open) => {
          if (!open) setFollowUpTarget(null);
        }}
        enquiry={followUpTarget}
      />

      <EnquiryDetailsSheet
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        request={selectedRequest}
        pickupPartners={pickupPartners}
        onAssign={(partnerId) =>
          selectedRequest &&
          reassignMutation.mutate({ id: selectedRequest.id, partnerId })
        }
        assigning={reassignMutation.isPending}
        onApprove={handleApprove}
        onReject={handleReject}
        statusPending={updateStatusMutation.isPending}
        onDelete={(id) => setPendingDeleteIds([id])}
        assignees={staffAssignees}
        onAssignStaff={(staffId) =>
          selectedRequest && assignStaffMutation.mutate({ ids: [selectedRequest.id], staffId })
        }
        assigningStaff={assignStaffMutation.isPending}
        onUpdated={(next) =>
          setSelectedRequest((prev) => (prev && prev.id === next.id ? { ...prev, ...next } : prev))
        }
      />

      <AlertDialog open={pendingDeleteIds !== null} onOpenChange={(open) => !open && setPendingDeleteIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {pendingDeleteIds?.length ?? 0} enquir{pendingDeleteIds?.length === 1 ? "y" : "ies"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {pendingDeleteIds?.length === 1 ? "this enquiry" : "the selected enquiries"} from
              Hub, including linked pickup jobs. Converted shipments are kept. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (pendingDeleteIds?.length) deleteMutation.mutate(pendingDeleteIds);
              }}
              data-testid="button-confirm-delete-enquiries"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Details panel                                                               */
/* -------------------------------------------------------------------------- */

type ActivityEntry = { id: string; actorName: string; summary: string; createdAt: string };

/** Who did what on this enquiry (from the Hub activity log). */
function EnquiryHistory({ requestId }: { requestId: string }) {
  const { data = [], isLoading } = useQuery<ActivityEntry[]>({
    queryKey: [`/api/hub-staff/activity?entityId=${encodeURIComponent(requestId)}&limit=30`],
    staleTime: 10_000,
  });
  if (isLoading || data.length === 0) return null;
  return (
    <DetailSection icon={Clock} title="History">
      <ol className="space-y-2.5">
        {data.map((entry) => (
          <li key={entry.id} className="flex gap-3 text-sm">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary/60" />
            <div className="min-w-0">
              <p className="truncate">
                <span className="font-medium">{entry.actorName}</span>
                <span className="text-muted-foreground"> · {entry.summary}</span>
              </p>
              <p className="text-xs text-muted-foreground">{format(new Date(entry.createdAt), "d MMM yyyy, h:mm a")}</p>
            </div>
          </li>
        ))}
      </ol>
    </DetailSection>
  );
}

function DetailSection({
  icon: Icon,
  title,
  action,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      <header className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h4 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="h-4 w-4 text-primary" />
          {title}
        </h4>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Fact({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/50 px-3 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 truncate text-sm font-semibold", mono && "font-mono")}>{value}</dd>
    </div>
  );
}

function PartyCard({
  role,
  name,
  phone,
  email,
  address,
}: {
  role: "Sender" | "Receiver";
  name: string;
  phone: string;
  email?: string | null;
  address: string;
}) {
  return (
    <div className="min-w-0 space-y-1.5 rounded-lg border bg-muted/20 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{role}</p>
      <p className="truncate text-sm font-semibold">{name}</p>
      {phone ? (
        <a href={`tel:${phone}`} className="flex items-center gap-1.5 text-sm text-primary hover:underline">
          <Phone className="h-3.5 w-3.5" />
          {phone}
        </a>
      ) : null}
      {email ? (
        <a href={`mailto:${email}`} className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground hover:underline">
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{email}</span>
        </a>
      ) : null}
      {address ? (
        <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{address}</span>
        </p>
      ) : null}
    </div>
  );
}

function EnquiryDetailsSheet({
  open,
  onOpenChange,
  request,
  pickupPartners,
  onAssign,
  assigning,
  onApprove,
  onReject,
  statusPending,
  onDelete,
  onUpdated,
  assignees,
  onAssignStaff,
  assigningStaff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  request: EnquiryRow | null;
  pickupPartners: PickupPartner[];
  onAssign: (partnerId?: string) => void;
  assigning: boolean;
  onApprove: (request: EnquiryRow) => void;
  onReject: (request: EnquiryRow) => void;
  statusPending: boolean;
  onDelete: (id: string) => void;
  onUpdated: (next: BookingRequest) => void;
  assignees: Assignee[];
  onAssignStaff: (staffId: string | null) => void;
  assigningStaff: boolean;
}) {
  const received = receivedLabel(request?.createdAt);
  const dims = request
    ? [request.packageLength, request.packageWidth, request.packageHeight].filter(Boolean)
    : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-xl"
        data-testid="sheet-enquiry-details"
      >
        {request ? (
          <>
            <SheetHeader className="space-y-3 border-b bg-muted/30 px-5 pb-4 pt-5 text-left">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <StatusBadge status={request.status} />
                <ChannelBadge request={request} />
                <ConfirmationBadge status={request.confirmationStatus} />
                <Badge variant="secondary" className="font-normal">
                  {request.shipmentType === "international" ? "International" : "Domestic"}
                  {request.shipmentType === "international" && request.destinationCountry
                    ? ` · ${request.destinationCountry}`
                    : ""}
                </Badge>
              </div>
              <div>
                <SheetTitle className="font-mono text-xl">{request.xgooOrderId || `#${request.requestNumber}`}</SheetTitle>
                <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
                  <span>Enquiry #{request.requestNumber}</span>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {received.primary} ({received.secondary})
                  </span>
                </SheetDescription>
              </div>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <UserCheck className="h-4 w-4 text-primary" />
                    Assigned to
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {request.assignedStaffName && request.assignedAt
                      ? `${request.assignedStaffName} since ${format(new Date(request.assignedAt), "d MMM, h:mm a")}`
                      : "The staff member responsible for following up this enquiry."}
                  </p>
                </div>
                <Select
                  value={request.assignedStaffId || "none"}
                  onValueChange={(value) => onAssignStaff(value === "none" ? null : value)}
                  disabled={assigningStaff}
                >
                  <SelectTrigger className="w-full sm:w-56" data-testid="select-enquiry-assignee">
                    <SelectValue placeholder="Choose staff" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not assigned</SelectItem>
                    {request.assignedStaffId && !assignees.some((a) => a.id === request.assignedStaffId) ? (
                      <SelectItem value={request.assignedStaffId}>{request.assignedStaffName || "Staff"}</SelectItem>
                    ) : null}
                    {assignees.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name}
                        {person.role ? ` · ${person.role}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <EnquiryFollowUpReminderCard request={request} onUpdated={onUpdated} />

              <EnquiryFollowUp request={request} onUpdated={onUpdated} />

              <EnquiryHistory requestId={request.id} />

              <DetailSection icon={UserRound} title="Sender & receiver">
                <div className="grid gap-3 sm:grid-cols-2">
                  <PartyCard
                    role="Sender"
                    name={request.senderName}
                    phone={request.senderPhone}
                    email={request.senderEmail}
                    address={joinAddress([
                      request.senderAddress,
                      request.senderCity,
                      request.senderState,
                      request.senderPincode,
                    ])}
                  />
                  <PartyCard
                    role="Receiver"
                    name={request.receiverName}
                    phone={request.receiverPhone}
                    address={joinAddress([
                      request.receiverAddress,
                      request.receiverCity,
                      request.receiverState,
                      request.receiverPincode,
                    ])}
                  />
                </div>
              </DetailSection>

              <DetailSection icon={Package} title="Package & service">
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Fact label="Weight" value={request.weight ? `${request.weight} kg` : "—"} />
                  <Fact label="Pieces" value={request.numberOfPieces || 1} />
                  <Fact label="Declared value" value={request.declaredValue ? `₹${request.declaredValue}` : "—"} />
                  <Fact label="Service" value={<span className="capitalize">{request.serviceType || "surface"}</span>} />
                  {dims.length ? <Fact label="Dimensions" value={`${dims.join(" × ")} cm`} /> : null}
                  {request.courierPreference ? <Fact label="Courier" value={request.courierPreference} /> : null}
                </dl>
                {request.contentDescription || request.packageItems?.length ? (
                  <div className="mt-3 space-y-1 text-sm">
                    {request.contentDescription ? (
                      <p>
                        <span className="text-muted-foreground">Contents: </span>
                        {request.contentDescription}
                      </p>
                    ) : null}
                    {request.packageItems?.length ? (
                      <p>
                        <span className="text-muted-foreground">Items: </span>
                        {request.packageItems.join(", ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </DetailSection>

              {request.pickupDate || request.pickupTimeSlot || request.pickupLocationName || canAssign(request) || request.pickupJob ? (
                <DetailSection icon={Truck} title="Pickup">
                  <div className="space-y-3">
                    {request.pickupDate || request.pickupTimeSlot ? (
                      <p className="flex items-center gap-2 text-sm">
                        <CalendarClock className="h-4 w-4 text-muted-foreground" />
                        {request.pickupDate || "—"}
                        {request.pickupTimeSlot ? ` · ${request.pickupTimeSlot.replace("-", " – ")}` : ""}
                      </p>
                    ) : null}
                    {request.pickupLocationName ? (
                      <div className="flex items-start justify-between gap-3 text-sm">
                        <p className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          {request.pickupLocationName}
                        </p>
                        {request.pickupLat && request.pickupLng ? (
                          <a
                            href={`https://www.google.com/maps?q=${request.pickupLat},${request.pickupLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
                          >
                            Map
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                      </div>
                    ) : null}
                    {canAssign(request) ? (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground">Pickup partner</p>
                        <Select
                          value={request.pickupJob?.partnerId || "unassigned"}
                          onValueChange={(value) => onAssign(value === "unassigned" ? undefined : value)}
                          disabled={assigning}
                        >
                          <SelectTrigger data-testid="select-enquiry-partner">
                            <SelectValue placeholder="Choose a pickup partner" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unassigned">Unassigned — auto-assign if available</SelectItem>
                            {assignablePartners(pickupPartners, request).map((partner) => (
                              <SelectItem key={partner.id} value={partner.id}>
                                {partner.name} · {partner.phone}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          {request.pickupJob
                            ? `${request.pickupJob.partnerName || "Unassigned"} · ${
                                pickupJobLabels[request.pickupJob.status] || request.pickupJob.status
                              }`
                            : "No pickup partner yet. Choose one for this store’s doorstep collection."}
                        </p>
                      </div>
                    ) : request.pickupJob ? (
                      <p className="text-sm">
                        {request.pickupJob.partnerName || "Unassigned"}
                        <span className="text-muted-foreground">
                          {" "}
                          · {pickupJobLabels[request.pickupJob.status] || request.pickupJob.status}
                        </span>
                      </p>
                    ) : null}
                  </div>
                </DetailSection>
              ) : null}

              <DetailSection icon={FileText} title="Quotation">
                {request.quotation ? (
                  <div className="flex items-end justify-between gap-3">
                    <div className="space-y-1 text-sm">
                      <p className="text-muted-foreground">Quote {request.quotation.quotationNumber}</p>
                      <p className="text-xs">
                        {quoteStatusLabels[request.quotation.status] || request.quotation.status}
                      </p>
                    </div>
                    <p className="text-2xl font-bold tabular-nums text-primary">
                      {formatQuoteAmount(request.quotation.totalAmount)}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No quotation has been sent yet. The pickup partner sends this after inspection.
                  </p>
                )}
              </DetailSection>

              {request.packagePhotoUrls?.length ? (
                <DetailSection icon={ImageIcon} title={`Photos (${request.packagePhotoUrls.length})`}>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {request.packagePhotoUrls.map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={url}
                          alt="Enquiry package"
                          className="aspect-square w-full rounded-lg border object-cover transition-opacity hover:opacity-90"
                        />
                      </a>
                    ))}
                  </div>
                </DetailSection>
              ) : null}

              {request.notes ? (
                <DetailSection icon={StickyNote} title={request.source === "meta_ads" ? "Lead details" : "Notes"}>
                  <p className="whitespace-pre-wrap text-sm">{request.notes}</p>
                </DetailSection>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t bg-card px-5 py-3 sm:flex-row sm:items-center">
              <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive sm:mr-auto"
                onClick={() => onDelete(request.id)}
                data-testid="button-delete-enquiry"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
              {["pending", "reviewed", "approved"].includes(request.status) ? (
                <>
                  <Button variant="outline" onClick={() => onReject(request)} disabled={statusPending}>
                    {statusPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}
                    Reject
                  </Button>
                  <Button onClick={() => onApprove(request)} disabled={statusPending}>
                    {statusPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                    Approve & convert to booking
                  </Button>
                </>
              ) : (
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
              )}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
