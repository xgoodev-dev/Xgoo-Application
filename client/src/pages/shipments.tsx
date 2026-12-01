import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { format } from "date-fns";
import {
  Package,
  Plus,
  Search,
  Filter,
  Truck,
  CheckCircle,
  Printer,
  Receipt,
  FileText,
  Download,
  X,
  ArrowRight,
  ExternalLink,
  Inbox,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  PARTNER_SYNC_STATUS_LABELS,
  type PartnerSyncStatus,
} from "@shared/partner-sync";
import {
  isPartnerPulledSource,
  shipmentImportSourceLabel,
} from "@shared/partner-import";
import type { ShipmentWithRelations } from "@shared/schema";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { scopeHubRecords } from "@/lib/hub-store-scope";

const PAGE_SIZE = 25;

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
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { isCommandWorkspace, branchId } = useStaffAccess();
  const { store: operatingStore } = useOperatingStore();
  const { data: shipmentRows, isLoading } = useQuery<ShipmentWithRelations[]>({
    queryKey: ["/api/shipments"],
    staleTime: 0,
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

  const pullPartnersMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/shipments/pull-from-partners", { days: 365 });
      return (await res.json()) as {
        delhivery: { created: number; updated: number; skipped: number; error?: string };
        worldFirst: { created: number; updated: number; skipped: number; error?: string };
      };
    },
    onSuccess: (summary) => {
      queryClient.invalidateQueries({ queryKey: ["/api/shipments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      const d = summary.delhivery;
      const w = summary.worldFirst;
      const parts = [
        `Delhivery: ${d.created} new, ${d.updated} updated${d.error ? ` (${d.error})` : ""}`,
        `World First: ${w.created} new, ${w.updated} updated${w.error ? ` (${w.error})` : ""}`,
      ];
      toast({
        title: "Pulled partner bookings",
        description: parts.join(" · "),
        variant: d.error && w.error ? "destructive" : "default",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Pull failed",
        description: error.message || "Could not pull partner shipments",
        variant: "destructive",
      });
    },
  });

  const filteredShipments = useMemo(
    () =>
      shipments?.filter((shipment) => {
        const q = search.toLowerCase();
        const matchesSearch =
          search === "" ||
          shipment.bookingNumber.toLowerCase().includes(q) ||
          shipment.xgooOrderId?.toLowerCase().includes(q) ||
          shipment.channelOrderId?.toLowerCase().includes(q) ||
          shipment.awbNumber?.toLowerCase().includes(q) ||
          shipment.externalAwb?.toLowerCase().includes(q) ||
          shipment.senderName.toLowerCase().includes(q) ||
          shipment.receiverName.toLowerCase().includes(q);

        const matchesStatus = statusFilter === "all" || shipment.status === statusFilter;
        return matchesSearch && matchesStatus;
      }) ?? [],
    [shipments, search, statusFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredShipments.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageShipments = filteredShipments.slice(pageStart, pageStart + PAGE_SIZE);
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
  }, [search, statusFilter]);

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

  return (
    <div className="flex h-[calc(100dvh-3.5rem-2rem)] flex-col gap-4 overflow-hidden md:h-[calc(100dvh-3.5rem-3rem)]">
      <div className="flex shrink-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Shipments</h1>
          <p className="text-muted-foreground">Manage all your shipments</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => pullPartnersMutation.mutate()}
            disabled={pullPartnersMutation.isPending}
            data-testid="button-pull-partner-shipments"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${pullPartnersMutation.isPending ? "animate-spin" : ""}`} />
            {pullPartnersMutation.isPending ? "Pulling…" : "Pull from Delhivery & World First"}
          </Button>
          <Button asChild data-testid="button-new-shipment">
            <Link href="/bookings/new">
              <Plus className="mr-2 h-4 w-4" />
              New Booking
            </Link>
          </Button>
        </div>
      </div>

      <Card className="shrink-0 border-[#FF4907]/25 bg-[#FFF7F3]">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FF4907]/10 text-[#FF4907]">
              <Inbox className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-900">Looking for customer orders?</p>
              <p className="text-xs text-zinc-600">
                Go, Pro, and In Store orders sit under Bookings until you book them with a courier. Then they appear here as shipments.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" className="shrink-0 border-[#FF4907]/30" data-testid="button-go-booking-requests">
            <Link href="/bookings">
              Open Bookings
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="shrink-0">
        <CardContent className="p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search by XGoo ID, booking #, AWB, sender, receiver..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
                data-testid="input-search-shipments"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px]" data-testid="select-status-filter">
                <Filter className="mr-2 h-4 w-4" />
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

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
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
              <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
                <Table className="min-w-[1520px]" containerClassName="overflow-visible">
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
                      <TableHead className="w-[140px] bg-background">Booking #</TableHead>
                      <TableHead className="w-[120px] bg-background">Order ID</TableHead>
                      <TableHead className="w-[130px] bg-background">AWB</TableHead>
                      <TableHead className="w-[160px] bg-background">Sender</TableHead>
                      <TableHead className="w-[180px] bg-background">Receiver</TableHead>
                      <TableHead className="w-[140px] bg-background">Partner</TableHead>
                      <TableHead className="w-[110px] bg-background">Total</TableHead>
                      <TableHead className="w-[110px] bg-background">Partner amt</TableHead>
                      <TableHead className="w-[110px] bg-background">Status</TableHead>
                      <TableHead className="w-[120px] bg-background">Partner sync</TableHead>
                      <TableHead className="w-[120px] bg-background">Date</TableHead>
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
                            {isPartnerPulledSource(shipment.importSource) ? (
                              <Badge
                                variant="outline"
                                className="mt-1 block w-fit border-[#FF4907]/40 bg-[#FFF7F3] text-[10px] font-medium text-[#FF4907]"
                              >
                                {shipmentImportSourceLabel(shipment.importSource)}
                              </Badge>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {shipment.channelOrderId || shipment.xgooOrderId || "—"}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {shipment.externalAwb || shipment.awbNumber || "-"}
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium text-sm">{shipment.senderName}</div>
                              <div className="text-xs text-muted-foreground">
                                {shipment.senderCity || "-"}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium text-sm">{shipment.receiverName}</div>
                              <div className="text-xs text-muted-foreground">
                                {shipment.receiverCity || "-"}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>{shipment.courierPartner?.name || "-"}</TableCell>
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
                          <TableCell>
                            <Badge variant="outline" className="text-xs font-normal">
                              {PARTNER_SYNC_STATUS_LABELS[
                                (shipment.partnerSyncStatus ?? "pending") as PartnerSyncStatus
                              ]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                            {shipment.bookedAt
                              ? format(new Date(shipment.bookedAt), "dd MMM, HH:mm")
                              : "-"}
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
                              <ActionButton
                                href={`/shipments/${shipment.id}/label`}
                                label="Print Label"
                                icon={Printer}
                                testId={`action-label-${shipment.id}`}
                              />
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
                    of <span className="font-medium text-foreground">{filteredShipments.length}</span>
                  </p>
                  <div className="flex items-center gap-2">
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
            <div className="py-16 text-center">
              <Package className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
              <h3 className="text-lg font-medium mb-1">No shipments found</h3>
              <p className="text-muted-foreground mb-4">
                {search || statusFilter !== "all"
                  ? "Try adjusting your filters"
                  : "Create your first booking to get started"}
              </p>
              {!search && statusFilter === "all" && (
                <Button asChild>
                  <Link href="/bookings/new">
                    <Plus className="mr-2 h-4 w-4" />
                    New Booking
                  </Link>
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
