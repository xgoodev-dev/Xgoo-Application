import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Box,
  Calculator,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Inbox,
  Info,
  Package,
  ReceiptText,
  SlidersHorizontal,
  Truck,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Area, Bar, CartesianGrid, Cell, ComposedChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { EmptyState, PageShell } from "@/components/layout/hub-page";
import { CommandStoreOverview } from "@/components/command/CommandStoreOverview";
import { WeightShippedPanel } from "@/components/dashboard/WeightShippedPanel";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { scopeHubRecords } from "@/lib/hub-store-scope";
import { apiRequest } from "@/lib/queryClient";
import { quotationForEnquiry, type EnquiryWithQuote } from "@/lib/enquiry-quote";
import { isCustomerBookingOrder } from "@/lib/booking-orders";
import { cn } from "@/lib/utils";
import type { CourierPartner, ShipmentWithRelations, Quotation } from "@shared/schema";
import {
  ANALYTICS_DATE_PRESET_LABELS,
  ANALYTICS_DATE_PRESETS,
  ANALYTICS_IMPORT_SOURCES,
  ANALYTICS_SHIPMENT_TYPES,
  buildAnalyticsQueryString,
  formatAnalyticsRangeLabel,
  parseAnalyticsDatePreset,
  resolveAnalyticsDateRange,
  type AnalyticsDatePreset,
  type AnalyticsImportSource,
  type AnalyticsShipmentType,
  type DashboardStatsPayload,
} from "@shared/analytics-date-range";

interface ReportData {
  dateWise: Array<{ date: string; bookings: number; revenue: string }>;
  partnerWise: Array<{ partnerId: string; partnerName: string; bookings: number; revenue: string }>;
  customerWise: Array<{ customerId: string; customerName: string; bookings: number; revenue: string }>;
  summary: {
    totalBookings: number;
    totalRevenue: string;
    avgBookingValue: string;
    topPartner: string;
    topCustomer: string;
  };
}

/** Card surface for this page: soft rounded panels that work in light and dark. */
const panel = "rounded-xl border border-border/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

const STATUS_META: Record<string, { label: string; color: string; badge: string; icon: LucideIcon }> = {
  booked: {
    label: "Booked",
    color: "#FF6A1A",
    badge: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    icon: Package,
  },
  picked_up: {
    label: "Picked Up",
    color: "#0EA5E9",
    badge: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
    icon: Truck,
  },
  in_transit: {
    label: "In Transit",
    color: "#8B5CF6",
    badge: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
    icon: Truck,
  },
  delivered: {
    label: "Delivered",
    color: "#22C55E",
    badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  cancelled: {
    label: "Cancelled",
    color: "#D4D4D8",
    badge: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    icon: XCircle,
  },
};

const KPI_TONES = {
  orange: {
    card: "bg-orange-50/70 border-orange-100 dark:bg-orange-500/10 dark:border-orange-500/20",
    icon: "bg-orange-100 text-[#FF4907] dark:bg-orange-500/20",
  },
  blue: {
    card: "bg-blue-50/70 border-blue-100 dark:bg-blue-500/10 dark:border-blue-500/20",
    icon: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300",
  },
  green: {
    card: "bg-emerald-50/70 border-emerald-100 dark:bg-emerald-500/10 dark:border-emerald-500/20",
    icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  amber: {
    card: "bg-amber-50/70 border-amber-100 dark:bg-amber-500/10 dark:border-amber-500/20",
    icon: "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300",
  },
  rose: {
    card: "bg-rose-50/70 border-rose-100 dark:bg-rose-500/10 dark:border-rose-500/20",
    icon: "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300",
  },
} as const;

const trendChartConfig = {
  bookings: { label: "Bookings", color: "#FF6A1A" },
  revenue: { label: "Revenue", color: "#22C55E" },
} satisfies ChartConfig;

const TYPE_COLORS = ["#FF6A1A", "#8B5CF6", "#0EA5E9"];

function formatCurrency(amount: string | number) {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(num) ? num : 0);
}

function formatCurrencyShort(amount: number) {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
  return `₹${Math.round(amount)}`;
}

/** Signed whole-number percentage change, or null when there is nothing to compare against. */
function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function KpiCard({
  title,
  value,
  icon: Icon,
  tone,
  change,
  changeHint,
  loading,
}: {
  title: string;
  value: number;
  icon: LucideIcon;
  tone: keyof typeof KPI_TONES;
  change?: number | null;
  changeHint?: string;
  loading?: boolean;
}) {
  const t = KPI_TONES[tone];
  return (
    <div className={cn("flex min-w-0 items-center gap-3 rounded-xl border p-3.5 sm:gap-4 sm:p-4", t.card)}>
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full sm:h-14 sm:w-14", t.icon)}>
        <Icon className="h-5 w-5 sm:h-7 sm:w-7" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-foreground/80 sm:text-sm">{title}</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
          {loading ? (
            <Skeleton className="h-8 w-14" />
          ) : (
            <span className="text-2xl font-bold leading-none tabular-nums text-foreground sm:text-[1.75rem]">
              {value.toLocaleString("en-IN")}
            </span>
          )}
          {!loading && change != null ? (
            <span className="flex flex-col items-end leading-tight">
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
                  change >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
                )}
              >
                {change >= 0 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                {change >= 0 ? "+" : ""}
                {change}%
              </span>
              {changeHint ? <span className="hidden text-[10px] text-muted-foreground sm:block">{changeHint}</span> : null}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  icon,
  info,
  action,
  className,
  children,
}: {
  title: string;
  icon?: ReactNode;
  info?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(panel, "flex min-w-0 flex-col p-4 sm:p-5", className)}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-foreground">
          {icon}
          <span className="truncate">{title}</span>
          {info ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Info className="h-4 w-4 shrink-0 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent>{info}</TooltipContent>
            </Tooltip>
          ) : null}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function ViewLink({ href, label = "View All", testId }: { href: string; label?: string; testId?: string }) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {label}
      <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

function Donut({
  data,
  total,
  centerLabel,
}: {
  data: Array<{ key: string; label: string; value: number; color: string }>;
  total: number;
  centerLabel: string;
}) {
  const config = Object.fromEntries(data.map((d) => [d.key, { label: d.label, color: d.color }])) as ChartConfig;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <ChartContainer config={config} className="aspect-square h-full w-full">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie
              data={data}
              dataKey="value"
              nameKey="key"
              innerRadius={58}
              outerRadius={82}
              paddingAngle={data.length > 1 ? 1.5 : 0}
              stroke="none"
              startAngle={90}
              endAngle={-270}
            >
              {data.map((entry) => (
                <Cell key={entry.key} fill={entry.color} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums text-foreground">{total.toLocaleString("en-IN")}</span>
          <span className="text-xs text-muted-foreground">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {data.map((d) => (
          <li key={d.key} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2.5 text-sm">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
            <span className="truncate text-foreground/80">{d.label}</span>
            <span className="text-right font-semibold tabular-nums text-foreground">{d.value.toLocaleString("en-IN")}</span>
            <span className="w-14 text-right text-xs tabular-nums text-muted-foreground">
              ({total > 0 ? ((d.value / total) * 100).toFixed(1) : "0.0"}%)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-muted/40 text-muted-foreground">
      <Icon className="h-4 w-4" />
    </span>
  );
}

export default function DashboardPage() {
  const { isCommandWorkspace, branchId } = useStaffAccess();
  const { store: operatingStore } = useOperatingStore();
  const [preset, setPreset] = useState<AnalyticsDatePreset>("this_month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [partnerId, setPartnerId] = useState("all");
  const [shipmentType, setShipmentType] = useState<"all" | AnalyticsShipmentType>("all");
  const [importSource, setImportSource] = useState<"all" | AnalyticsImportSource>("all");

  const range = useMemo(
    () =>
      resolveAnalyticsDateRange(preset, {
        customFrom,
        customTo,
      }),
    [preset, customFrom, customTo],
  );

  const analyticsQuery = useMemo(
    () =>
      buildAnalyticsQueryString({
        from: range.from,
        to: range.to,
        partnerId: partnerId === "all" ? null : partnerId,
        shipmentType: shipmentType === "all" ? null : shipmentType,
        importSource: importSource === "all" ? null : importSource,
      }),
    [range.from, range.to, partnerId, shipmentType, importSource],
  );

  const rangeLabel = formatAnalyticsRangeLabel(range.from, range.to);

  const { data: partners = [] } = useQuery<CourierPartner[]>({
    queryKey: ["/api/partners"],
  });

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStatsPayload>({
    queryKey: ["/api/dashboard/stats", analyticsQuery],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/dashboard/stats?${analyticsQuery}`);
      return (await res.json()) as DashboardStatsPayload;
    },
    staleTime: 0,
  });

  const { data: recentShipments, isLoading: shipmentsLoading } = useQuery<ShipmentWithRelations[]>({
    queryKey: ["/api/shipments"],
    staleTime: 0,
  });
  // Match Shipments page: super admin on Hub falls back to primary/operating store.
  const hubShipments = scopeHubRecords(recentShipments, {
    isCommandWorkspace,
    branchId: branchId || operatingStore?.id || null,
  });
  const hubStats = stats;

  const { data: bookingRequests, isLoading: requestsLoading } = useQuery<EnquiryWithQuote[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
  });
  const { data: quotations = [] } = useQuery<Quotation[]>({
    queryKey: ["/api/quotations"],
  });
  const recentBookings = (bookingRequests || [])
    .filter((request) => isCustomerBookingOrder(request))
    .map((request) => ({
      ...request,
      quotation: quotationForEnquiry(request, quotations),
    }));

  const { data: reportData, isLoading: chartsLoading } = useQuery<ReportData>({
    queryKey: ["/api/reports", analyticsQuery],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/reports?${analyticsQuery}`);
      return (await res.json()) as ReportData;
    },
  });

  const trendData =
    reportData?.dateWise
      .slice()
      .reverse()
      .map((row) => ({
        date: format(new Date(`${row.date}T00:00:00`), "d MMM"),
        revenue: parseFloat(row.revenue) || 0,
        bookings: row.bookings,
      })) ?? [];

  const statusCounts = hubStats?.statusCounts || {};
  const statusData = (["booked", "picked_up", "in_transit", "delivered", "cancelled"] as const)
    .map((key) => ({ key, label: STATUS_META[key].label, value: statusCounts[key] || 0, color: STATUS_META[key].color }))
    .filter((d) => d.value > 0 || d.key !== "picked_up");
  const totalStatus = statusData.reduce((s, d) => s + d.value, 0);

  const partnerRows = (hubStats?.byPartner.length ? hubStats.byPartner : reportData?.partnerWise || [])
    .slice()
    .sort((a, b) => b.bookings - a.bookings)
    .slice(0, 5);
  const partnerMax = Math.max(1, ...partnerRows.map((p) => p.bookings));

  const statusBooked = statusCounts.booked || 0;
  const statusInTransit = statusCounts.in_transit || hubStats?.period.inTransit || 0;
  const statusDelivered = statusCounts.delivered || hubStats?.period.delivered || 0;
  const statusCancelled = statusCounts.cancelled || 0;
  const statusPickedUp = statusCounts.picked_up || 0;
  const pendingPickup = statusBooked + statusPickedUp;
  const totalShipments = hubStats?.period.bookings || totalStatus;
  const bookingChange = percentChange(hubStats?.period.bookings || 0, hubStats?.compare.bookings || 0);
  const pendingPayments = parseFloat(hubStats?.pendingPayments || "0");
  const failedSyncCount = hubShipments.filter((s) => s.partnerSyncStatus === "failed").length;

  const attentionItems = [
    hubStats?.pendingBookingRequests
      ? {
          lead: String(hubStats.pendingBookingRequests),
          label: `Pending Booking${hubStats.pendingBookingRequests === 1 ? "" : "s"}`,
          href: "/bookings",
        }
      : null,
    pendingPayments > 0
      ? { lead: "", icon: ReceiptText, label: `${formatCurrency(pendingPayments)} Unpaid Invoices`, href: "/invoices" }
      : null,
    failedSyncCount > 0
      ? {
          lead: String(failedSyncCount),
          label: `Shipment${failedSyncCount === 1 ? "" : "s"} failed to sync`,
          href: "/shipments",
        }
      : null,
    pendingPickup > 0
      ? {
          lead: String(pendingPickup),
          label: `Pending Pickup${pendingPickup === 1 ? "" : "s"}`,
          href: "/shipments",
        }
      : null,
  ].filter(Boolean) as Array<{ lead: string; icon?: LucideIcon; label: string; href: string }>;

  const quickActionLinks = [
    { href: "/bookings/new", label: "New Booking", icon: Box, testId: "button-quick-new-booking" },
    {
      href: "/rate-calculator",
      label: isCommandWorkspace ? "Rate Calculator" : "Rate Estimator",
      icon: Calculator,
      testId: "button-quick-rate-calculator",
    },
    { href: "/shipments", label: "Track Shipment", icon: Truck, testId: "button-quick-track" },
    { href: "/invoices", label: "Create Invoice", icon: FileText },
    { href: "/reports", label: "Download Reports", icon: Download, testId: "button-quick-reports" },
  ];

  const typeData = (hubStats?.byShipmentType || []).map((row, i) => ({
    key: row.label,
    label: row.label,
    value: row.bookings,
    color: TYPE_COLORS[i % TYPE_COLORS.length],
  }));
  const typeTotal = typeData.reduce((s, d) => s + d.value, 0);

  const activeFilterCount =
    (partnerId !== "all" ? 1 : 0) + (shipmentType !== "all" ? 1 : 0) + (importSource !== "all" ? 1 : 0);

  const heading = isCommandWorkspace
    ? `${XGOO_MODULES.command.name} dashboard`
    : `${greeting()}${operatingStore?.name ? `, ${operatingStore.name}` : ""}`;

  return (
    <PageShell width="full" className="mx-auto max-w-[1600px] gap-4 sm:gap-5">
      {/* Header */}
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground sm:text-[1.75rem]">
            {heading}
            {!isCommandWorkspace ? <span className="ml-1.5" aria-hidden>👋</span> : null}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground sm:text-base">
            {isCommandWorkspace
              ? `Control every XGoo app and ${XGOO_MODULES.hub.name} store from one place.`
              : "Here’s what’s happening with your shipments."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={preset} onValueChange={(value) => setPreset(parseAnalyticsDatePreset(value))}>
            <SelectTrigger
              className="h-11 min-w-0 flex-1 gap-2 rounded-lg bg-card px-3.5 sm:w-auto sm:flex-none"
              data-testid="select-dashboard-period"
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate text-sm font-medium">{rangeLabel}</span>
              <span className="sr-only">
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {ANALYTICS_DATE_PRESETS.map((key) => (
                <SelectItem key={key} value={key}>
                  {ANALYTICS_DATE_PRESET_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 rounded-lg bg-card px-3.5" aria-label="Filters">
                <SlidersHorizontal className="h-4 w-4" />
                <span className="ml-2 hidden sm:inline">Filters</span>
                {activeFilterCount > 0 ? (
                  <span className="ml-2 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                    {activeFilterCount}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3 rounded-xl">
              <p className="text-sm font-semibold">Filter dashboard</p>
              <Select value={partnerId} onValueChange={setPartnerId}>
                <SelectTrigger className="w-full rounded-lg" data-testid="select-dashboard-partner">
                  <SelectValue placeholder="All partners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All partners</SelectItem>
                  {partners
                    .filter((p) => p.isActive !== false)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Select
                value={shipmentType}
                onValueChange={(value) => setShipmentType(value === "all" ? "all" : (value as AnalyticsShipmentType))}
              >
                <SelectTrigger className="w-full rounded-lg" data-testid="select-dashboard-type">
                  <SelectValue placeholder="All types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {ANALYTICS_SHIPMENT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type === "domestic" ? "Domestic" : "International"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={importSource}
                onValueChange={(value) => setImportSource(value === "all" ? "all" : (value as AnalyticsImportSource))}
              >
                <SelectTrigger className="w-full rounded-lg" data-testid="select-dashboard-source">
                  <SelectValue placeholder="All sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  {ANALYTICS_IMPORT_SOURCES.map((source) => (
                    <SelectItem key={source} value={source}>
                      {source === "hub" ? "Hub booked" : source === "delhivery" ? "Delhivery" : "World First"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {activeFilterCount > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setPartnerId("all");
                    setShipmentType("all");
                    setImportSource("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
          <Button asChild className="h-11 w-full rounded-lg px-5 text-base font-semibold shadow-sm sm:w-auto">
            <Link href="/bookings/new">
              <span className="mr-1.5 text-xl leading-none">+</span>
              New Booking
            </Link>
          </Button>
        </div>
      </div>

      {preset === "custom" ? (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="rounded-lg sm:w-[170px]"
            data-testid="input-dashboard-from"
          />
          <Input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="rounded-lg sm:w-[170px]"
            data-testid="input-dashboard-to"
          />
        </div>
      ) : null}

      {isCommandWorkspace ? <CommandStoreOverview compact /> : null}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <KpiCard
            title="Total Shipments"
            value={totalShipments}
            icon={Box}
            tone="orange"
            change={bookingChange}
            changeHint="vs prior period"
            loading={statsLoading}
          />
        </div>
        <KpiCard title="In Transit" value={statusInTransit} icon={Truck} tone="blue" loading={statsLoading} />
        <KpiCard title="Delivered" value={statusDelivered} icon={CheckCircle2} tone="green" loading={statsLoading} />
        <KpiCard title="Pending Pickup" value={pendingPickup} icon={CalendarClock} tone="amber" loading={statsLoading} />
        <KpiCard title="Cancelled" value={statusCancelled} icon={XCircle} tone="rose" loading={statsLoading} />
      </div>

      <WeightShippedPanel shipments={hubShipments} loading={shipmentsLoading} />

      {/* Main grid */}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Panel
            title="Bookings vs Revenue"
            info={`Daily bookings and revenue for ${rangeLabel}`}
            action={<ViewLink href="/reports" label="View Report" />}
          >
            <div className="mb-1 flex items-center justify-center gap-5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF6A1A]" />
                Bookings
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                Revenue
              </span>
            </div>
            {chartsLoading ? (
              <Skeleton className="h-[220px] w-full rounded-lg" />
            ) : trendData.length > 0 ? (
              <ChartContainer config={trendChartConfig} className="aspect-auto h-[220px] w-full">
                <ComposedChart data={trendData} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dash-revenue-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22C55E" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#22C55E" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="dash-bookings-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FF6A1A" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#FF8A3D" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    interval="preserveStartEnd"
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="left"
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    width={32}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={formatCurrencyShort}
                    width={52}
                    tick={{ fontSize: 11 }}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(value, name) => (
                          <div className="flex w-full justify-between gap-4">
                            <span className="text-muted-foreground">{name === "revenue" ? "Revenue" : "Bookings"}</span>
                            <span className="font-semibold tabular-nums">
                              {name === "revenue" ? formatCurrency(Number(value)) : String(value)}
                            </span>
                          </div>
                        )}
                      />
                    }
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="bookings"
                    fill="url(#dash-bookings-fill)"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={44}
                  />
                  <Area
                    yAxisId="right"
                    type="monotone"
                    dataKey="revenue"
                    stroke="#22C55E"
                    strokeWidth={2.5}
                    fill="url(#dash-revenue-fill)"
                    dot={{ r: 4, fill: "hsl(var(--card))", stroke: "#22C55E", strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ChartContainer>
            ) : (
              <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
                No booking or revenue data for this period
              </div>
            )}
          </Panel>

          <Panel title="Shipment Status" action={<ViewLink href="/shipments" />}>
            {statsLoading ? (
              <Skeleton className="h-[200px] w-full rounded-lg" />
            ) : totalStatus > 0 ? (
              <div className="flex flex-1 items-center">
                <Donut data={statusData} total={totalStatus} centerLabel="Shipments" />
              </div>
            ) : (
              <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                No shipments in this period
              </div>
            )}
          </Panel>

          <Panel
            title="Courier Partner Performance"
            info={`Bookings per courier partner for ${rangeLabel}`}
            action={<ViewLink href="/partners" />}
          >
            {chartsLoading || statsLoading ? (
              <Skeleton className="h-[180px] w-full rounded-lg" />
            ) : partnerRows.length > 0 ? (
              <ul className="space-y-3">
                {partnerRows.map((p) => (
                  <li key={p.partnerId} className="grid grid-cols-[auto_minmax(0,7rem)_1fr_auto] items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border bg-muted/40 text-xs font-bold text-foreground">
                      {p.partnerName.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate text-sm text-foreground/80">{p.partnerName}</span>
                    <span className="h-3 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-gradient-to-r from-[#FF4907] to-[#FF8A3D]"
                        style={{ width: `${Math.max(4, (p.bookings / partnerMax) * 100)}%` }}
                      />
                    </span>
                    <span className="w-8 text-right text-sm font-semibold tabular-nums">{p.bookings}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex h-[160px] items-center justify-center text-sm text-muted-foreground">
                No partner data for this period
              </div>
            )}
          </Panel>

          <Panel title="Domestic vs International" info={`Shipment type split for ${rangeLabel}`}>
            {statsLoading ? (
              <Skeleton className="h-[200px] w-full rounded-lg" />
            ) : typeTotal > 0 ? (
              <div className="flex flex-1 items-center">
                <Donut data={typeData} total={typeTotal} centerLabel="Shipments" />
              </div>
            ) : (
              <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                No type split yet
              </div>
            )}
          </Panel>

          <Panel
            title="Recent Bookings"
            icon={<CalendarDays className="h-5 w-5 text-primary" />}
            action={<ViewLink href="/bookings" />}
          >
            {requestsLoading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-lg" />
                ))}
              </div>
            ) : recentBookings.length > 0 ? (
              <ul className="divide-y">
                {recentBookings.slice(0, 4).map((req) => (
                  <li key={req.id} className="flex min-w-0 items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <RowIcon icon={Box} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{req.requestNumber}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        To: {req.receiverCity || req.receiverName || "N/A"}
                      </p>
                    </div>
                    {req.quotation ? (
                      <span className="shrink-0 text-sm font-semibold tabular-nums">
                        {formatCurrency(req.quotation.totalAmount)}
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-2.5 py-1 text-xs font-medium capitalize",
                        STATUS_META.booked.badge,
                      )}
                    >
                      {req.status === "pending" ? "Booked" : req.status.replace(/_/g, " ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={Inbox} title="No customer booking requests yet" />
            )}
          </Panel>

          <Panel
            title="Recent Shipments"
            icon={<Truck className="h-5 w-5 text-primary" />}
            action={<ViewLink href="/shipments" testId="link-view-all-shipments" />}
          >
            {shipmentsLoading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-lg" />
                ))}
              </div>
            ) : hubShipments.length > 0 ? (
              <ul className="divide-y">
                {hubShipments.slice(0, 4).map((shipment) => {
                  const meta = STATUS_META[shipment.status] || STATUS_META.booked;
                  const StatusIcon = meta.icon;
                  return (
                    <li key={shipment.id} className="flex min-w-0 items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <RowIcon icon={Box} />
                      <Link href={`/shipments/${shipment.id}`} className="min-w-0 flex-1 hover:underline">
                        <p className="truncate text-sm font-semibold text-foreground">{shipment.bookingNumber}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          To: {shipment.receiverCity || "N/A"}
                          {shipment.courierPartner?.name ? ` · ${shipment.courierPartner.name}` : ""}
                        </p>
                      </Link>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium",
                          meta.badge,
                        )}
                      >
                        <StatusIcon className="h-3.5 w-3.5" />
                        {meta.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={Package}
                title="No shipments yet"
                action={
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/bookings/new">Create your first booking</Link>
                  </Button>
                }
              />
            )}
          </Panel>
        </div>

        {/* Right rail */}
        <div className="order-first grid min-w-0 content-start gap-4 md:grid-cols-2 xl:order-none xl:grid-cols-1">
          <Panel title="Quick Actions" icon={<Zap className="h-5 w-5 fill-primary text-primary" />}>
            <nav className="space-y-2">
              {quickActionLinks.map((item, index) => (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  data-testid={item.testId}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                    index === 0
                      ? "border-primary/20 bg-primary/10 text-primary hover:bg-primary/15"
                      : "border-border/70 text-foreground hover:bg-muted/60",
                  )}
                >
                  <item.icon className={cn("h-[18px] w-[18px]", index === 0 ? "text-primary" : "text-muted-foreground")} />
                  {item.label}
                  <ChevronRight className="ml-auto h-4 w-4 opacity-70" />
                </Link>
              ))}
            </nav>
          </Panel>

          <Panel
            title="Needs Attention"
            icon={<AlertTriangle className="h-5 w-5 fill-rose-500 text-white dark:text-card" />}
            className="border-rose-100 dark:border-rose-500/20"
            action={
              attentionItems.length > 0 ? (
                <span className="rounded-md bg-rose-600 px-2 py-0.5 text-xs font-bold tabular-nums text-white">
                  {attentionItems.length}
                </span>
              ) : null
            }
          >
            {attentionItems.length > 0 ? (
              <ul className="-mx-2">
                {attentionItems.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-muted/60"
                    >
                      <span className="flex w-6 shrink-0 justify-center text-base font-bold tabular-nums text-primary">
                        {item.icon ? <item.icon className="h-[18px] w-[18px]" /> : item.lead}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{item.label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">All clear for now</p>
            )}
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}
