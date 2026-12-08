import { useEffect, useMemo, useRef, useState } from "react";
import { ShipmentWhatsAppIndicator, useShipmentWhatsAppStatus } from "@/components/shipments/ShipmentWhatsAppPanel";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { addDays, format, subDays, startOfDay } from "date-fns";
import {
  Package,
  Plus,
  Search,
  Truck,
  CheckCircle,
  Printer,
  Receipt,
  FileText,
  Download,
  X,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, MobileCard, MobileField, PageHeader, PageShell, StatTile } from "@/components/layout/hub-page";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  isPartnerPulledSource,
  shipmentImportSourceLabel,
  shipmentSourceShortLabel,
} from "@shared/partner-import";
import type { ShipmentWithRelations } from "@shared/schema";
import { ShipmentCustomerCell } from "@/components/shipments/ShipmentCustomer";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { scopeHubRecords } from "@/lib/hub-store-scope";
import {
  openPartnerLabel,
  type PartnerLabelKind,
} from "@/lib/partner-labels";

const PAGE_SIZE = 25;
const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;

type DateRangeKey = "today" | "yesterday" | "7" | "30" | "90" | "365" | "all" | "custom";

/** [start, end) in ms for the date filter; null = no limit on that side. */
function dateRangeBounds(
  key: DateRangeKey,
  customFrom: string,
  customTo: string,
): { start: number | null; end: number | null } {
  const today = startOfDay(new Date());
  switch (key) {
    case "all":
      return { start: null, end: null };
    case "today":
      return { start: today.getTime(), end: addDays(today, 1).getTime() };
    case "yesterday":
      return { start: subDays(today, 1).getTime(), end: today.getTime() };
    case "custom": {
      const from = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : null;
      const to = customTo ? addDays(startOfDay(new Date(`${customTo}T00:00:00`)), 1) : null;
      return { start: from?.getTime() ?? null, end: to?.getTime() ?? null };
    }
    default:
      // "Last N days" includes today.
      return { start: subDays(today, Number.parseInt(key, 10) - 1).getTime(), end: null };
  }
}

function carrierTabKey(shipment: ShipmentWithRelations): string {
  if (shipment.importSource === "delhivery") return "delhivery";
  if (shipment.importSource === "world_first") return "world_first";
  const name = shipment.courierPartner?.name?.trim() || "";
  const code = shipment.courierPartner?.code?.trim() || "";
  if (/delhivery/i.test(name) || /delhivery/i.test(code)) return "delhivery";
  if (/world\s*first/i.test(name) || /^wf/i.test(code)) return "world_first";
  if (shipment.courierPartnerId) return `partner:${shipment.courierPartnerId}`;
  return "hub";
}

function carrierTabLabel(key: string, shipment?: ShipmentWithRelations): string {
  if (key === "all") return "All Shipments";
  if (key === "hub") return "XGoo Hub";
  if (key === "delhivery") return "Delhivery";
  if (key === "world_first") return "World First";
  return shipment?.courierPartner?.name?.trim() || "Other";
}

function shipmentHasCourierAwb(shipment: ShipmentWithRelations): boolean {
  const awb = (shipment.externalAwb || shipment.awbNumber || "").trim();
  return Boolean(awb) && !/^ORD-/i.test(awb);
}

/** The courier's own waybill (Delhivery AWB, World First AWB, paper AWB). Null while pending. */
function courierAwb(shipment: ShipmentWithRelations): string | null {
  const awb = (shipment.externalAwb || shipment.awbNumber || "").trim();
  return awb && !/^ORD-/i.test(awb) ? awb : null;
}

/** Hub's own AWB, shown only when it differs from the courier's waybill. */
function hubAwb(shipment: ShipmentWithRelations): string | null {
  const awb = (shipment.awbNumber || "").trim();
  if (!awb || /^ORD-/i.test(awb) || awb === courierAwb(shipment)) return null;
  return awb;
}

function CourierAwbText({ shipment }: { shipment: ShipmentWithRelations }) {
  const awb = courierAwb(shipment);
  if (awb) return <>{awb}</>;
  const pending = /^ORD-/i.test((shipment.externalAwb || shipment.awbNumber || "").trim());
  return <span className="text-muted-foreground">{pending ? "Awaiting AWB" : "—"}</span>;
}

/** International and medicine markers, so these bookings stand out in the list. */
function ShipmentKindBadges({ shipment }: { shipment: ShipmentWithRelations }) {
  const international = shipment.shipmentType === "international";
  const medicine = shipment.contentCategory === "medicine";
  if (!international && !medicine) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {international ? (
        <span className="rounded bg-blue-50 px-1.5 py-px text-[10px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
          International
        </span>
      ) : null}
      {medicine ? (
        <span className="rounded bg-emerald-50 px-1.5 py-px text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          Medicine
        </span>
      ) : null}
    </span>
  );
}

function shipmentSupportsPartnerLabels(shipment: ShipmentWithRelations): boolean {
  const key = carrierTabKey(shipment);
  return (key === "delhivery" || key === "world_first") && shipmentHasCourierAwb(shipment);
}

const statusColors: Record<string, string> = {
  booked:
    "bg-amber-100 text-amber-700 dark:bg-zinc-800 dark:text-zinc-200 dark:border dark:border-zinc-700",
  picked_up:
    "bg-blue-100 text-blue-700 dark:bg-zinc-800 dark:text-blue-400 dark:border dark:border-zinc-700",
  in_transit:
    "bg-purple-100 text-purple-700 dark:bg-zinc-800 dark:text-purple-300 dark:border dark:border-zinc-700",
  delivered:
    "bg-green-100 text-green-700 dark:bg-zinc-800 dark:text-green-400 dark:border dark:border-zinc-700",
  cancelled:
    "bg-red-100 text-red-700 dark:bg-zinc-800 dark:text-red-400 dark:border dark:border-zinc-700",
};

const statusLabels: Record<string, string> = {
  booked: "Booked",
  picked_up: "Picked Up",
  in_transit: "In Transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const nextStatus: Record<string, string> = {
  booked: "picked_up",
  picked_up: "in_transit",
  in_transit: "delivered",
};

const nextStatusAction: Record<string, { label: string; icon: typeof Truck }> = {
  booked: { label: "Mark Picked Up", icon: Truck },
  picked_up: { label: "Mark In Transit", icon: Package },
  in_transit: { label: "Mark Delivered", icon: CheckCircle },
};

function formatCurrency(amount: string | number) {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  if (!Number.isFinite(num)) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(0);
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function moneyValue(value: string | number | null | undefined): number {
  const num = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(num) ? num : 0;
}

/** Partner / contract cost — prefer shippingCharges, else baseAmount for partner pulls. */
function partnerAmountOf(shipment: ShipmentWithRelations): number {
  const shipping = moneyValue(shipment.shippingCharges);
  if (shipping > 0) return shipping;
  const base = moneyValue(shipment.baseAmount);
  if (base > 0) return base;
  if (isPartnerPulledSource(shipment.importSource)) {
    return moneyValue(shipment.totalAmount);
  }
  return 0;
}

function ActionButton({
  href,
  label,
  icon: Icon,
  onClick,
  testId,
}: {
  href?: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
  testId?: string;
}) {
  const className = "h-8 w-8 shrink-0";

  const inner = href ? (
    <Button variant="outline" size="icon" className={className} asChild data-testid={testId}>
      <Link href={href}>
        <Icon className="h-3.5 w-3.5" />
      </Link>
    </Button>
  ) : (
    <Button variant="outline" size="icon" className={className} onClick={onClick} data-testid={testId}>
      <Icon className="h-3.5 w-3.5" />
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>{inner}</TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

export default function ShipmentsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [partnerFilter, setPartnerFilter] = useState<string>("all");
  const [carrierTab, setCarrierTab] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRangeKey>("all");
  const todayInput = format(new Date(), "yyyy-MM-dd");
  const [customFrom, setCustomFrom] = useState(todayInput);
  const [customTo, setCustomTo] = useState(todayInput);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [labelLoadingId, setLabelLoadingId] = useState<string | null>(null);
  const autoSyncedRef = useRef(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { isCommandWorkspace, branchId } = useStaffAccess();
  const { store: operatingStore } = useOperatingStore();
  const { data: shipmentRows, isLoading, isFetching, refetch } = useQuery<ShipmentWithRelations[]>({
    queryKey: ["/api/shipments"],
    staleTime: 30_000,
    refetchInterval: AUTO_SYNC_INTERVAL_MS,
  });
  const shipments = scopeHubRecords(shipmentRows, {
    isCommandWorkspace,
    branchId: branchId || operatingStore?.id || null,
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return apiRequest("PATCH", `/api/shipments/${id}/status`, { status });
    },
    onSuccess: () => {
      toast({ title: "Status Updated", description: "Shipment status has been updated." });
      queryClient.invalidateQueries({ queryKey: ["/api/shipments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update status",
        variant: "destructive",
      });
    },
  });

  const syncPartnersMutation = useMutation({
    mutationFn: async (opts?: { quiet?: boolean }) => {
      const quiet = Boolean(opts?.quiet);
      const res = await apiRequest("POST", "/api/shipments/pull-from-partners", { days: 365 });
      const summary = (await res.json()) as {
        delhivery: { created: number; updated: number; skipped: number; error?: string };
        worldFirst: { created: number; updated: number; skipped: number; error?: string };
      };
      return { summary, quiet };
    },
    onSuccess: ({ summary, quiet }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/shipments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      if (quiet) return;
      const d = summary.delhivery;
      const w = summary.worldFirst;
      toast({
        title: "Shipments synced",
        description: [
          `Delhivery: ${d.created} new, ${d.updated} updated${d.error ? ` (${d.error})` : ""}`,
          `World First: ${w.created} new, ${w.updated} updated${w.error ? ` (${w.error})` : ""}`,
        ].join(" · "),
        variant: d.error && w.error ? "destructive" : "default",
      });
    },
    onError: (error: Error, vars) => {
      if (vars?.quiet) return;
      toast({
        title: "Sync failed",
        description: error.message || "Could not sync partner shipments",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    if (autoSyncedRef.current) return;
    autoSyncedRef.current = true;
    syncPartnersMutation.mutate({ quiet: true });
    const timer = window.setInterval(() => {
      syncPartnersMutation.mutate({ quiet: true });
    }, AUTO_SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-once live sync
  }, []);

  const statusCounts = useMemo(() => {
    const counts = {
      total: shipments?.length ?? 0,
      booked: 0,
      in_transit: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const shipment of shipments ?? []) {
      if (shipment.status === "booked" || shipment.status === "picked_up") counts.booked += 1;
      else if (shipment.status === "in_transit") counts.in_transit += 1;
      else if (shipment.status === "delivered") counts.delivered += 1;
      else if (shipment.status === "cancelled") counts.cancelled += 1;
    }
    return counts;
  }, [shipments]);

  const carrierTabs = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const shipment of shipments ?? []) {
      const key = carrierTabKey(shipment);
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, label: carrierTabLabel(key, shipment), count: 1 });
    }
    const ordered = Array.from(map.values()).sort((a, b) => {
      const rank = (key: string) =>
        key === "hub" ? 0 : key === "delhivery" ? 1 : key === "world_first" ? 2 : 10;
      const diff = rank(a.key) - rank(b.key);
      return diff !== 0 ? diff : b.count - a.count;
    });
    return [{ key: "all", label: "All Shipments", count: shipments?.length ?? 0 }, ...ordered];
  }, [shipments]);

  const partnerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const shipment of shipments ?? []) {
      if (shipment.courierPartnerId && shipment.courierPartner?.name) {
        map.set(shipment.courierPartnerId, shipment.courierPartner.name);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const { start: rangeStartMs, end: rangeEndMs } = dateRangeBounds(dateRange, customFrom, customTo);
    const recencyMs = (shipment: {
      bookedAt?: string | Date | null;
      createdAt?: string | Date | null;
      updatedAt?: string | Date | null;
      partnerSyncedAt?: string | Date | null;
    }) => {
      for (const value of [
        shipment.bookedAt,
        shipment.createdAt,
        shipment.updatedAt,
        shipment.partnerSyncedAt,
      ]) {
        if (!value) continue;
        const ms = new Date(value).getTime();
        if (!Number.isNaN(ms)) return ms;
      }
      return 0;
    };
    return (
      shipments?.filter((shipment) => {
        const haystack = [
          shipment.bookingNumber,
          shipment.xgooOrderId,
          shipment.channelOrderId,
          shipment.awbNumber,
          shipment.externalAwb,
          shipment.senderName,
          shipment.senderCity,
          shipment.receiverName,
          shipment.receiverCity,
          shipment.bookedByCustomer?.name,
          shipment.bookedByCustomer?.phone,
          shipment.courierPartner?.name,
          shipmentSourceShortLabel(shipment.importSource),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const matchesSearch = !q || haystack.includes(q);

        const matchesStatus = statusFilter === "all" || shipment.status === statusFilter;
        const matchesSource =
          sourceFilter === "all" || (shipment.importSource || "hub") === sourceFilter;
        const matchesPartner =
          partnerFilter === "all" || shipment.courierPartnerId === partnerFilter;
        const matchesCarrier = carrierTab === "all" || carrierTabKey(shipment) === carrierTab;
        const bookedMs = recencyMs(shipment);
        const matchesDate =
          (rangeStartMs == null && rangeEndMs == null) ||
          (bookedMs > 0 &&
            (rangeStartMs == null || bookedMs >= rangeStartMs) &&
            (rangeEndMs == null || bookedMs < rangeEndMs));
        return (
          matchesSearch &&
          matchesStatus &&
          matchesSource &&
          matchesPartner &&
          matchesCarrier &&
          matchesDate
        );
      }) ?? []
    ).sort((a, b) => recencyMs(b) - recencyMs(a));
  }, [shipments, search, statusFilter, sourceFilter, partnerFilter, carrierTab, dateRange, customFrom, customTo]);

  const totalPages = Math.max(1, Math.ceil(filteredShipments.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageShipments = filteredShipments.slice(pageStart, pageStart + PAGE_SIZE);
  const whatsAppStatus = useShipmentWhatsAppStatus(pageShipments.map((s) => s.id));
  const pageEnd = Math.min(pageStart + pageShipments.length, filteredShipments.length);

  const amountTotals = useMemo(() => {
    let totalAmountSum = 0;
    let partnerAmountSum = 0;
    const byPartner = new Map<string, number>();
    for (const shipment of filteredShipments) {
      totalAmountSum += moneyValue(shipment.totalAmount);
      const partnerAmt = partnerAmountOf(shipment);
      partnerAmountSum += partnerAmt;
      const partnerName = shipment.courierPartner?.name?.trim() || "No partner";
      byPartner.set(partnerName, (byPartner.get(partnerName) || 0) + partnerAmt);
    }
    return {
      totalAmountSum,
      partnerAmountSum,
      byPartner: Array.from(byPartner.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [filteredShipments]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sourceFilter, partnerFilter, carrierTab, dateRange, customFrom, customTo]);

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setSourceFilter("all");
    setPartnerFilter("all");
    setDateRange("all");
    setCustomFrom(todayInput);
    setCustomTo(todayInput);
    setCarrierTab("all");
  };

  const handleSync = async () => {
    await syncPartnersMutation.mutateAsync({ quiet: false });
    await refetch();
  };

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const allVisibleSelected =
    pageShipments.length > 0 && pageShipments.every((s) => selectedIds.has(s.id));
  const someVisibleSelected = pageShipments.some((s) => selectedIds.has(s.id));

  const toggleRow = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleAllVisible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        for (const shipment of pageShipments) next.add(shipment.id);
      } else {
        for (const shipment of pageShipments) next.delete(shipment.id);
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const advanceStatus = async (ids: string[]) => {
    const targets = ids
      .map((id) => shipments?.find((s) => s.id === id))
      .filter((s): s is ShipmentWithRelations => !!s && s.status !== "delivered" && !!nextStatus[s.status]);

    if (targets.length === 0) {
      toast({ title: "Nothing to update", description: "Selected shipments are already delivered.", variant: "destructive" });
      return;
    }

    try {
      await Promise.all(
        targets.map((s) =>
          updateStatusMutation.mutateAsync({ id: s.id, status: nextStatus[s.status] }),
        ),
      );
      toast({
        title: "Status updated",
        description: `${targets.length} shipment${targets.length > 1 ? "s" : ""} advanced.`,
      });
      clearSelection();
    } catch {
      /* mutation onError handles toast */
    }
  };

  const openBulkPaths = (pathSuffix: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    ids.forEach((id) => window.open(`/shipments/${id}/${pathSuffix}`, "_blank", "noopener,noreferrer"));
    toast({
      title: "Opened in new tabs",
      description: `${ids.length} document${ids.length > 1 ? "s" : ""} opened.`,
    });
  };

  const handlePartnerLabel = async (shipment: ShipmentWithRelations, kind: PartnerLabelKind) => {
    setLabelLoadingId(shipment.id);
    try {
      const result = await openPartnerLabel(shipment.id, kind);
      const titles: Record<PartnerLabelKind, string> = {
        shipping: "Print AWB ready",
        printAwb: "Print AWB ready",
        vendor: "Vendor AWB ready",
        box: "Label ready",
        invoice: "Invoice ready",
        authority: "Authority Letter ready",
        vendorInvoice: "Vendor Invoice ready",
      };
      toast({
        title: titles[kind],
        description: result.forwardingNo
          ? `AWB ${result.awb} · Vendor ${result.forwardingNo}`
          : `AWB ${result.awb}`,
      });
    } catch (error) {
      toast({
        title: "Could not open label",
        description: error instanceof Error ? error.message : "Label download failed",
        variant: "destructive",
      });
    } finally {
      setLabelLoadingId(null);
    }
  };

  const renderLabelsMenu = (shipment: ShipmentWithRelations, testId: string) => (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 shrink-0"
              disabled={labelLoadingId === shipment.id}
              data-testid={testId}
            >
              {labelLoadingId === shipment.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">Print / download labels</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href={`/shipments/${shipment.id}/label`}>
            <Tag className="mr-2 h-4 w-4" />
            Hub label
          </Link>
        </DropdownMenuItem>
        {shipmentSupportsPartnerLabels(shipment) ? (
          <>
            <DropdownMenuSeparator />
            {carrierTabKey(shipment) === "world_first" ? (
              <>
                {(
                  [
                    ["authority", "Authority Letter"],
                    ["printAwb", "Print AWB"],
                    ["box", "Label"],
                    ["invoice", "Invoice"],
                    ["vendor", "Vendor AWB"],
                    ["vendorInvoice", "Vendor Invoice"],
                  ] as const
                ).map(([kind, label]) => (
                  <DropdownMenuItem
                    key={kind}
                    onSelect={() => void handlePartnerLabel(shipment, kind)}
                  >
                    <Printer className="mr-2 h-4 w-4" />
                    {label}
                  </DropdownMenuItem>
                ))}
              </>
            ) : (
              <DropdownMenuItem
                onSelect={() => void handlePartnerLabel(shipment, "shipping")}
              >
                <Printer className="mr-2 h-4 w-4" />
                Courier packing slip
              </DropdownMenuItem>
            )}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const hasActiveFilters =
    Boolean(search) ||
    statusFilter !== "all" ||
    sourceFilter !== "all" ||
    partnerFilter !== "all" ||
    carrierTab !== "all" ||
    dateRange !== "all";

  return (
    <PageShell width="full" className="[@media(min-width:1024px)_and_(min-height:900px)]:h-[calc(100dvh-3.5rem-3rem)] [@media(min-width:1024px)_and_(min-height:900px)]:gap-4 [@media(min-width:1024px)_and_(min-height:900px)]:overflow-hidden">
      <PageHeader
        className="shrink-0"
        title="Shipments"
        description="Manage and track all your shipments from all courier partners in one place."
        actions={
          <>
          <Button
            variant="outline"
            onClick={() => void handleSync()}
            disabled={syncPartnersMutation.isPending || isFetching}
            data-testid="button-sync-shipments"
          >
            <RefreshCw
              className={cn(
                "mr-2 h-4 w-4",
                (syncPartnersMutation.isPending || isFetching) && "animate-spin",
              )}
            />
            {syncPartnersMutation.isPending ? "Syncing…" : "Sync Shipments"}
          </Button>
          <Button asChild data-testid="button-new-shipment">
            <Link href="/bookings/new">
              <Plus className="mr-2 h-4 w-4" />
              New Booking
            </Link>
          </Button>
          </>
        }
      />

      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Total shipments", value: statusCounts.total, className: "text-foreground" },
          { label: "Booked", value: statusCounts.booked, className: "text-amber-600 dark:text-amber-400" },
          { label: "In transit", value: statusCounts.in_transit, className: "text-blue-600 dark:text-blue-400" },
          { label: "Delivered", value: statusCounts.delivered, className: "text-green-600 dark:text-green-400" },
          { label: "Cancelled", value: statusCounts.cancelled, className: "text-red-600 dark:text-red-400" },
        ].map((kpi, index) => (
          <StatTile
            key={kpi.label}
            label={kpi.label}
            value={<span className={kpi.className}>{kpi.value}</span>}
            className={cn("shadow-none", index === 0 && "max-sm:col-span-2")}
          />
        ))}
      </div>

      <div className="-mx-3 flex shrink-0 gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0 [scrollbar-width:thin]">
        {carrierTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setCarrierTab(tab.key)}
            className={cn(
              "whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition-colors",
              carrierTab === tab.key
                ? "border-primary bg-primary/10 font-medium text-primary"
                : "border-border bg-background text-muted-foreground hover:bg-muted/50",
            )}
            data-testid={`tab-carrier-${tab.key}`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      <Card className="shrink-0">
        <CardContent className="space-y-3 p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by booking, AWB, order ID, sender, receiver..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
              data-testid="input-search-shipments"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRangeKey)}>
              <SelectTrigger className="w-full sm:w-[150px]" data-testid="select-date-range">
                <SelectValue placeholder="Date range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="7">Last 7 Days</SelectItem>
                <SelectItem value="30">Last 30 Days</SelectItem>
                <SelectItem value="90">Last 90 Days</SelectItem>
                <SelectItem value="365">Last Year</SelectItem>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="custom">Custom range…</SelectItem>
              </SelectContent>
            </Select>
            {dateRange === "custom" ? (
              <div className="col-span-2 flex items-center gap-2">
                <Input
                  type="date"
                  aria-label="From date"
                  value={customFrom}
                  max={customTo || undefined}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full sm:w-[150px]"
                  data-testid="input-date-from"
                />
                <span className="text-sm text-muted-foreground">to</span>
                <Input
                  type="date"
                  aria-label="To date"
                  value={customTo}
                  min={customFrom || undefined}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full sm:w-[150px]"
                  data-testid="input-date-to"
                />
              </div>
            ) : null}
            <Select value={sourceFilter} onValueChange={setSourceFilter}>
              <SelectTrigger className="w-full sm:w-[150px]" data-testid="select-source-filter">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                <SelectItem value="hub">XGoo Hub</SelectItem>
                <SelectItem value="delhivery">Delhivery</SelectItem>
                <SelectItem value="world_first">World First</SelectItem>
              </SelectContent>
            </Select>
            <Select value={partnerFilter} onValueChange={setPartnerFilter}>
              <SelectTrigger className="w-full sm:w-[180px]" data-testid="select-partner-filter">
                <SelectValue placeholder="Courier partner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Partners</SelectItem>
                {partnerOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[140px]" data-testid="select-status-filter">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="booked">Booked</SelectItem>
                <SelectItem value="picked_up">Picked Up</SelectItem>
                <SelectItem value="in_transit">In Transit</SelectItem>
                <SelectItem value="delivered">Delivered</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <div className="col-span-2 flex gap-2 sm:ml-auto">
              <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={clearFilters} data-testid="button-clear-filters">
                Clear All
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedIds.size > 0 && (
        <Card className="shrink-0 border-primary/40 bg-primary/5">
          <CardContent className="p-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium mr-2">
              {selectedIds.size} selected
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => advanceStatus(Array.from(selectedIds))}
              disabled={updateStatusMutation.isPending}
            >
              <ArrowRight className="mr-1.5 h-3.5 w-3.5" />
              Advance Status
            </Button>
            <Button size="sm" variant="outline" onClick={() => openBulkPaths("label")}>
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              Print Labels
            </Button>
            <Button size="sm" variant="outline" onClick={() => openBulkPaths("bill")}>
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Customer Bills
            </Button>
            <Button size="sm" variant="outline" onClick={() => openBulkPaths("invoice")}>
              <Receipt className="mr-1.5 h-3.5 w-3.5" />
              Invoices
            </Button>
            <Button size="sm" variant="outline" onClick={() => openBulkPaths("invoice?download=1")}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Download Invoices
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection} className="ml-auto">
              <X className="mr-1.5 h-3.5 w-3.5" />
              Clear
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="flex flex-col overflow-hidden [@media(min-width:1024px)_and_(min-height:900px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:900px)]:flex-1">
        <CardContent className="flex flex-col p-0 [@media(min-width:1024px)_and_(min-height:900px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:900px)]:flex-1">
          {isLoading ? (
            <div className="space-y-4 p-6">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-4 w-4" />
                  <Skeleton className="h-10 w-10" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : filteredShipments.length > 0 ? (
            <>
              <div className="flex flex-col gap-2 p-3 md:hidden">
                {pageShipments.map((shipment) => {
                  const isSelected = selectedIds.has(shipment.id);
                  const advance = nextStatusAction[shipment.status];
                  const partnerAmt = partnerAmountOf(shipment);
                  return (
                    <MobileCard
                      key={shipment.id}
                      testId={`card-shipment-${shipment.id}`}
                      selected={isSelected}
                      title={
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(v) => toggleRow(shipment.id, v === true)}
                            aria-label={`Select ${shipment.bookingNumber}`}
                          />
                          <Link href={`/shipments/${shipment.id}`} className="truncate font-mono hover:underline">
                            {shipment.bookingNumber}
                          </Link>
                          <ShipmentWhatsAppIndicator entry={whatsAppStatus[shipment.id]} />
                        </span>
                      }
                      subtitle={
                        shipment.bookedAt ? format(new Date(shipment.bookedAt), "dd MMM yyyy, HH:mm") : "—"
                      }
                      badge={
                        <Badge variant="secondary" className={statusColors[shipment.status]}>
                          {statusLabels[shipment.status]}
                        </Badge>
                      }
                      footer={
                        <>
                          <Button asChild size="sm" variant="outline" className="flex-1">
                            <Link href={`/shipments/${shipment.id}`}>
                              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                              Open
                            </Link>
                          </Button>
                          {renderLabelsMenu(shipment, `card-action-labels-${shipment.id}`)}
                          <ActionButton href={`/shipments/${shipment.id}/bill`} label="Customer Bill" icon={FileText} />
                          <ActionButton href={`/shipments/${shipment.id}/invoice`} label="View Invoice" icon={Receipt} />
                          <ActionButton
                            href={`/shipments/${shipment.id}/invoice?download=1`}
                            label="Download Invoice"
                            icon={Download}
                          />
                          {advance && (
                            <ActionButton
                              label={advance.label}
                              icon={advance.icon}
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  id: shipment.id,
                                  status: nextStatus[shipment.status],
                                })
                              }
                            />
                          )}
                        </>
                      }
                    >
                      <MobileField label="From" full>
                        <ShipmentCustomerCell shipment={shipment} role="shipper" />
                      </MobileField>
                      <MobileField label="To" full>
                        <ShipmentCustomerCell shipment={shipment} role="consignee" />
                      </MobileField>
                      <MobileField label="Courier AWB">
                        <span className="font-mono text-xs"><CourierAwbText shipment={shipment} /></span>
                      </MobileField>
                      <MobileField label="Hub AWB">
                        <span className="font-mono text-xs">{hubAwb(shipment) || "—"}</span>
                      </MobileField>
                      <MobileField label="Order ID">
                        <span className="font-mono text-xs">{shipment.channelOrderId || shipment.xgooOrderId || "—"}</span>
                      </MobileField>
                      <MobileField label="Partner">
                        {shipment.courierPartner?.name || "—"}
                        <ShipmentKindBadges shipment={shipment} />
                        <span className="block text-xs text-muted-foreground">
                          {shipmentSourceShortLabel(shipment.importSource)}
                        </span>
                      </MobileField>
                      <MobileField label="Total">
                        <span className="font-semibold">{formatCurrency(shipment.totalAmount)}</span>
                        {partnerAmt > 0 ? (
                          <span className="block text-xs text-muted-foreground">Partner {formatCurrency(partnerAmt)}</span>
                        ) : null}
                      </MobileField>
                    </MobileCard>
                  );
                })}
              </div>
              <div className="hidden min-h-0 flex-1 overflow-auto overscroll-contain md:block md:max-h-[calc(100dvh-9rem)] [@media(min-width:1024px)_and_(min-height:900px)]:max-h-none">
                <Table className="min-w-[1680px]" containerClassName="overflow-visible">
                  <TableHeader className="sticky top-0 z-30 bg-background shadow-[0_1px_0_0_hsl(var(--border))]">
                    <TableRow>
                      <TableHead className="w-10 sticky left-0 z-40 bg-background">
                        <Checkbox
                          checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                          onCheckedChange={(v) => toggleAllVisible(v === true)}
                          aria-label="Select all shipments on this page"
                          data-testid="checkbox-select-all"
                        />
                      </TableHead>
                      <TableHead className="w-[150px] bg-background">Booking #</TableHead>
                      <TableHead className="w-[120px] bg-background">Order ID</TableHead>
                      <TableHead className="w-[130px] bg-background">Courier AWB</TableHead>
                      <TableHead className="w-[120px] bg-background">Hub AWB</TableHead>
                      <TableHead className="w-[170px] bg-background">From</TableHead>
                      <TableHead className="w-[170px] bg-background">To</TableHead>
                      <TableHead className="w-[140px] bg-background">Courier Partner</TableHead>
                      <TableHead className="w-[110px] bg-background">Source</TableHead>
                      <TableHead className="w-[100px] bg-background">Total</TableHead>
                      <TableHead className="w-[110px] bg-background">Partner amt</TableHead>
                      <TableHead className="w-[110px] bg-background">Status</TableHead>
                      <TableHead className="w-[120px] bg-background">Date & Time</TableHead>
                      <TableHead className="sticky right-0 z-40 w-[230px] min-w-[230px] bg-background shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.18)]">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageShipments.map((shipment) => {
                      const isSelected = selectedIds.has(shipment.id);
                      const advance = nextStatusAction[shipment.status];
                      const rowBg = isSelected ? "bg-primary/5" : "bg-background";
                      const partnerAmt = partnerAmountOf(shipment);

                      return (
                        <TableRow
                          key={shipment.id}
                          data-testid={`row-shipment-${shipment.id}`}
                          className={cn(isSelected && "bg-primary/5")}
                        >
                          <TableCell className={cn("sticky left-0 z-10", rowBg)}>
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(v) => toggleRow(shipment.id, v === true)}
                              aria-label={`Select ${shipment.bookingNumber}`}
                              data-testid={`checkbox-shipment-${shipment.id}`}
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            <Link
                              href={`/shipments/${shipment.id}`}
                              className="hover:underline"
                              data-testid={`link-shipment-${shipment.id}`}
                            >
                              {shipment.bookingNumber}
                            </Link>
                            <ShipmentWhatsAppIndicator entry={whatsAppStatus[shipment.id]} className="ml-1.5 align-middle" />
                            {isPartnerPulledSource(shipment.importSource) ? (
                              <Badge
                                variant="outline"
                                className="mt-1 block w-fit border-primary/40 bg-primary/10 text-[10px] font-medium text-primary"
                              >
                                {shipmentImportSourceLabel(shipment.importSource)}
                              </Badge>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {shipment.channelOrderId || shipment.xgooOrderId || "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            <CourierAwbText shipment={shipment} />
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {hubAwb(shipment) || "—"}
                          </TableCell>
                          <TableCell className="text-sm">
                            <ShipmentCustomerCell shipment={shipment} role="shipper" />
                          </TableCell>
                          <TableCell className="text-sm">
                            <ShipmentCustomerCell shipment={shipment} role="consignee" />
                          </TableCell>
                          <TableCell>
                            {shipment.courierPartner?.name || "—"}
                            <ShipmentKindBadges shipment={shipment} />
                          </TableCell>
                          <TableCell>
                            <span className="text-sm">
                              {shipmentSourceShortLabel(shipment.importSource)}
                            </span>
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">
                            {formatCurrency(shipment.totalAmount)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {partnerAmt > 0 ? formatCurrency(partnerAmt) : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className={statusColors[shipment.status]}>
                              {statusLabels[shipment.status]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                            {shipment.bookedAt
                              ? format(new Date(shipment.bookedAt), "dd MMM yyyy, HH:mm")
                              : "—"}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "sticky right-0 z-10 shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.18)]",
                              rowBg,
                            )}
                          >
                            <div className="flex flex-nowrap items-center gap-1">
                              <ActionButton
                                href={`/shipments/${shipment.id}`}
                                label="Partner sync"
                                icon={ExternalLink}
                                testId={`action-sync-${shipment.id}`}
                              />
                              {renderLabelsMenu(shipment, `action-labels-${shipment.id}`)}
                              <ActionButton
                                href={`/shipments/${shipment.id}/bill`}
                                label="Customer Bill"
                                icon={FileText}
                                testId={`action-bill-${shipment.id}`}
                              />
                              <ActionButton
                                href={`/shipments/${shipment.id}/invoice`}
                                label="View Invoice"
                                icon={Receipt}
                                testId={`action-invoice-${shipment.id}`}
                              />
                              <ActionButton
                                href={`/shipments/${shipment.id}/invoice?download=1`}
                                label="Download Invoice"
                                icon={Download}
                                testId={`action-download-${shipment.id}`}
                              />
                              {advance && (
                                <ActionButton
                                  label={advance.label}
                                  icon={advance.icon}
                                  testId={`action-status-${shipment.id}`}
                                  onClick={() =>
                                    updateStatusMutation.mutate({
                                      id: shipment.id,
                                      status: nextStatus[shipment.status],
                                    })
                                  }
                                />
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <div
                className="flex shrink-0 flex-col gap-3 border-t bg-background px-4 py-3"
                data-testid="shipments-pagination"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    Showing{" "}
                    <span className="font-medium text-foreground">
                      {pageStart + 1}-{pageEnd}
                    </span>{" "}
                    of{" "}
                    <span className="font-medium text-foreground">
                      {filteredShipments.length}
                    </span>{" "}
                    shipments
                  </p>
                  <div className="flex items-center justify-between gap-2 sm:justify-start">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                      data-testid="button-shipments-prev-page"
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      Previous
                    </Button>
                    <span className="min-w-[5.5rem] text-center text-sm font-medium">
                      Page {currentPage} / {totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                      data-testid="button-shipments-next-page"
                    >
                      Next
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div
                  className="flex flex-col gap-1 border-t border-border/60 pt-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-1"
                  data-testid="shipments-amount-totals"
                >
                  <p>
                    <span className="text-muted-foreground">Total amount:</span>{" "}
                    <span className="font-semibold text-foreground">
                      {formatCurrency(amountTotals.totalAmountSum)}
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Partner amount:</span>{" "}
                    <span className="font-semibold text-foreground">
                      {formatCurrency(amountTotals.partnerAmountSum)}
                    </span>
                  </p>
                  {amountTotals.byPartner.length > 0 ? (
                    <p className="text-muted-foreground sm:max-w-full">
                      {amountTotals.byPartner.map(([name, amount], index) => (
                        <span key={name}>
                          {index > 0 ? " · " : null}
                          <span className="text-foreground/80">{name}</span>{" "}
                          <span className="font-medium text-foreground">{formatCurrency(amount)}</span>
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              icon={Package}
              title="No shipments found"
              description={hasActiveFilters ? "Try adjusting your filters" : "Create your first booking to get started"}
              action={
                hasActiveFilters ? (
                  <Button type="button" variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/bookings/new">
                      <Plus className="mr-2 h-4 w-4" />
                      New Booking
                    </Link>
                  </Button>
                )
              }
            />
          )}
        </CardContent>
      </Card>
    </PageShell>
  );
}
