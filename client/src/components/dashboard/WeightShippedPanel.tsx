import { useMemo, useState } from "react";
import {
  addDays,
  addHours,
  addMonths,
  format,
  startOfDay,
  startOfHour,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
} from "date-fns";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Package, Scale, Trophy, Weight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import type { ShipmentWithRelations } from "@shared/schema";

type PeriodKey = "today" | "2d" | "3d" | "week" | "month" | "year";
type Bucket = "hour" | "day" | "month";

/** "Last N days" includes today, matching the Shipments page date filter. Weeks start on Monday. */
const PERIODS: Array<{ key: PeriodKey; label: string; start: (now: Date) => Date; bucket: Bucket }> = [
  { key: "today", label: "Today", start: (now) => startOfDay(now), bucket: "hour" },
  { key: "2d", label: "Last 2 days", start: (now) => startOfDay(subDays(now, 1)), bucket: "day" },
  { key: "3d", label: "Last 3 days", start: (now) => startOfDay(subDays(now, 2)), bucket: "day" },
  { key: "week", label: "This week", start: (now) => startOfWeek(now, { weekStartsOn: 1 }), bucket: "day" },
  { key: "month", label: "This month", start: (now) => startOfMonth(now), bucket: "day" },
  { key: "year", label: "This year", start: (now) => startOfYear(now), bucket: "month" },
];

const COURIER_COLORS: Record<string, string> = {
  delhivery: "#E11D48",
  world_first: "#2563EB",
};
const EXTRA_COLORS = ["#FF6A1A", "#16A34A", "#8B5CF6", "#0EA5E9", "#F59E0B", "#64748B"];

/** Same courier grouping as the Shipments page tabs. */
function courierOf(shipment: ShipmentWithRelations): { key: string; label: string } {
  const name = shipment.courierPartner?.name?.trim() || "";
  const code = shipment.courierPartner?.code?.trim() || "";
  if (shipment.importSource === "delhivery" || /delhivery/i.test(name) || /delhivery/i.test(code)) {
    return { key: "delhivery", label: "Delhivery" };
  }
  if (shipment.importSource === "world_first" || /world\s*first/i.test(name) || /^wf/i.test(code)) {
    return { key: "world_first", label: "World First" };
  }
  if (shipment.courierPartnerId) return { key: `p_${shipment.courierPartnerId}`, label: name || "Other" };
  return { key: "none", label: "No courier" };
}

/** Billed (chargeable) weight in kg, falling back to actual weight. */
function shipmentKg(shipment: ShipmentWithRelations): number {
  for (const value of [shipment.chargeableWeight, shipment.weight]) {
    const kg = Number.parseFloat(String(value ?? ""));
    if (Number.isFinite(kg) && kg > 0) return kg;
  }
  return 0;
}

function shipmentTime(shipment: ShipmentWithRelations): number | null {
  const when = shipment.bookedAt ?? shipment.createdAt;
  if (!when) return null;
  const at = new Date(when).getTime();
  return Number.isFinite(at) ? at : null;
}

function kgText(kg: number, digits = 1): string {
  return `${kg.toLocaleString("en-IN", { maximumFractionDigits: kg >= 1000 ? 0 : digits })} kg`;
}

function bucketStart(at: Date, bucket: Bucket): Date {
  if (bucket === "hour") return startOfHour(at);
  if (bucket === "day") return startOfDay(at);
  return startOfMonth(at);
}

function bucketLabel(at: Date, bucket: Bucket): string {
  if (bucket === "hour") return format(at, "ha");
  if (bucket === "day") return format(at, "d MMM");
  return format(at, "MMM");
}

function nextBucket(at: Date, bucket: Bucket): Date {
  if (bucket === "hour") return addHours(at, 1);
  if (bucket === "day") return addDays(at, 1);
  return addMonths(at, 1);
}

type ScopeKey = "all" | "domestic" | "international";

export function WeightShippedPanel({
  shipments,
  loading,
  className,
}: {
  shipments: ShipmentWithRelations[] | undefined;
  loading?: boolean;
  className?: string;
}) {
  const [periodKey, setPeriodKey] = useState<PeriodKey>("month");
  const [courierFilter, setCourierFilter] = useState("all");
  const [scope, setScope] = useState<ScopeKey>("all");

  // Couriers seen this year, with stable colours (independent of the filters).
  const couriers = useMemo(() => {
    const yearStart = startOfYear(new Date()).getTime();
    const totals = new Map<string, { label: string; kg: number }>();
    for (const shipment of shipments ?? []) {
      const at = shipmentTime(shipment);
      if (shipment.status === "cancelled" || at == null || at < yearStart) continue;
      const courier = courierOf(shipment);
      const row = totals.get(courier.key) ?? { label: courier.label, kg: 0 };
      row.kg += shipmentKg(shipment);
      totals.set(courier.key, row);
    }
    let extra = 0;
    return Array.from(totals.entries())
      .sort((a, b) => b[1].kg - a[1].kg)
      .map(([key, row]) => ({
        key,
        label: row.label,
        color: COURIER_COLORS[key] ?? EXTRA_COLORS[extra++ % EXTRA_COLORS.length],
      }));
  }, [shipments]);

  const period = PERIODS.find((row) => row.key === periodKey) ?? PERIODS[4];

  const view = useMemo(() => {
    const now = new Date();
    const start = period.start(now);
    const byCourier = new Map<string, { kg: number; count: number; domesticKg: number; internationalKg: number }>();
    const buckets = new Map<number, Record<string, number>>();
    for (let at = start; at.getTime() <= now.getTime(); at = nextBucket(at, period.bucket)) {
      buckets.set(at.getTime(), {});
    }

    for (const shipment of shipments ?? []) {
      if (shipment.status === "cancelled") continue;
      const at = shipmentTime(shipment);
      if (at == null || at < start.getTime() || at > now.getTime()) continue;
      const international = shipment.shipmentType === "international";
      if (scope === "domestic" && international) continue;
      if (scope === "international" && !international) continue;
      const courier = courierOf(shipment);
      if (courierFilter !== "all" && courier.key !== courierFilter) continue;
      const kg = shipmentKg(shipment);
      const row = byCourier.get(courier.key) ?? { kg: 0, count: 0, domesticKg: 0, internationalKg: 0 };
      row.kg += kg;
      row.count += 1;
      if (international) row.internationalKg += kg;
      else row.domesticKg += kg;
      byCourier.set(courier.key, row);
      const bucketKey = bucketStart(new Date(at), period.bucket).getTime();
      const bucket = buckets.get(bucketKey);
      if (bucket) bucket[courier.key] = (bucket[courier.key] ?? 0) + kg;
    }

    const rows = couriers
      .map((courier) => ({ ...courier, ...(byCourier.get(courier.key) ?? { kg: 0, count: 0, domesticKg: 0, internationalKg: 0 }) }))
      .filter((row) => row.count > 0);
    const totalKg = rows.reduce((sum, row) => sum + row.kg, 0);
    const totalCount = rows.reduce((sum, row) => sum + row.count, 0);
    const trend = Array.from(buckets.entries()).map(([at, values]) => ({
      label: bucketLabel(new Date(at), period.bucket),
      ...Object.fromEntries(Object.entries(values).map(([key, kg]) => [key, Math.round(kg * 10) / 10])),
    }));
    return { rows, totalKg, totalCount, trend, rangeLabel: `${format(start, "d MMM yyyy")} – ${format(now, "d MMM yyyy")}` };
  }, [shipments, couriers, period, scope, courierFilter]);

  const chartConfig = useMemo(
    () => Object.fromEntries(couriers.map((c) => [c.key, { label: c.label, color: c.color }])) as ChartConfig,
    [couriers],
  );
  const top = view.rows.reduce<(typeof view.rows)[number] | null>((best, row) => (!best || row.kg > best.kg ? row : best), null);
  const visibleCouriers = couriers.filter((c) => view.rows.some((row) => row.key === c.key));

  return (
    <section
      className={cn(
        "rounded-xl border border-border/70 bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5",
        className,
      )}
      data-testid="panel-weight-shipped"
    >
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Scale className="h-4 w-4 text-muted-foreground" />
            Weight Shipped
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Billed kg by booking date · cancelled excluded · {view.rangeLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={courierFilter} onValueChange={setCourierFilter}>
            <SelectTrigger className="h-9 w-[150px]" data-testid="select-weight-courier">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All couriers</SelectItem>
              {couriers.map((c) => (
                <SelectItem key={c.key} value={c.key}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={scope} onValueChange={(value) => setScope(value as ScopeKey)}>
            <SelectTrigger className="h-9 w-[150px]" data-testid="select-weight-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Domestic + Intl</SelectItem>
              <SelectItem value="domestic">Domestic</SelectItem>
              <SelectItem value="international">International</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap gap-1.5 rounded-lg bg-muted/50 p-1" role="tablist" aria-label="Period">
        {PERIODS.map((row) => (
          <button
            key={row.key}
            type="button"
            role="tab"
            aria-selected={row.key === periodKey}
            onClick={() => setPeriodKey(row.key)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              row.key === periodKey
                ? "bg-card text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`button-weight-period-${row.key}`}
          >
            {row.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-56 md:col-span-2" />
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Weight} label="Total weight" value={kgText(view.totalKg)} tone="text-primary" />
            <StatTile icon={Package} label="Shipments" value={view.totalCount.toLocaleString("en-IN")} />
            <StatTile
              icon={Scale}
              label="Avg per shipment"
              value={view.totalCount ? kgText(view.totalKg / view.totalCount, 2) : "—"}
            />
            <StatTile
              icon={Trophy}
              label="Top courier"
              value={top ? top.label : "—"}
              hint={top && view.totalKg ? `${((top.kg / view.totalKg) * 100).toFixed(0)}% of kg` : undefined}
            />
          </div>

          {view.totalCount === 0 ? (
            <p className="mt-6 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No shipments booked in this period.
            </p>
          ) : (
            <>
              <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="rounded-lg border p-4">
                  <p className="mb-3 text-sm font-medium">Kg by courier</p>
                  <div className="flex flex-col items-center gap-4 sm:flex-row">
                    <div className="relative h-[180px] w-[180px] shrink-0">
                      <ChartContainer config={chartConfig} className="aspect-square h-full w-full">
                        <PieChart>
                          <ChartTooltip
                            content={
                              <ChartTooltipContent
                                hideLabel
                                nameKey="key"
                                formatter={(value, _name, item) => (
                                  <span className="flex w-full justify-between gap-3">
                                    <span>{item.payload.label}</span>
                                    <span className="font-semibold tabular-nums">{kgText(Number(value))}</span>
                                  </span>
                                )}
                              />
                            }
                          />
                          <Pie
                            data={view.rows}
                            dataKey="kg"
                            nameKey="key"
                            innerRadius={60}
                            outerRadius={86}
                            paddingAngle={view.rows.length > 1 ? 2 : 0}
                            stroke="none"
                            startAngle={90}
                            endAngle={-270}
                          >
                            {view.rows.map((row) => (
                              <Cell key={row.key} fill={row.color} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ChartContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-xl font-bold tabular-nums">
                          {view.totalKg.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                        </span>
                        <span className="text-xs text-muted-foreground">kg total</span>
                      </div>
                    </div>
                    <ul className="w-full min-w-0 flex-1 space-y-2.5">
                      {view.rows.map((row) => (
                        <li key={row.key} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2.5 text-sm">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                          <span className="truncate text-foreground/80">{row.label}</span>
                          <span className="text-right font-semibold tabular-nums">{kgText(row.kg)}</span>
                          <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                            {view.totalKg ? ((row.kg / view.totalKg) * 100).toFixed(1) : "0.0"}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="min-w-0 rounded-lg border p-4">
                  <p className="mb-3 text-sm font-medium">
                    Kg {period.bucket === "hour" ? "by hour" : period.bucket === "day" ? "by day" : "by month"}
                  </p>
                  <ChartContainer config={chartConfig} className="aspect-auto h-[200px] w-full">
                    <BarChart data={view.trend} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={12} fontSize={11} />
                      <YAxis tickLine={false} axisLine={false} width={44} fontSize={11} tickFormatter={(v) => `${v}`} />
                      <ChartTooltip
                        cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                        content={
                          <ChartTooltipContent
                            formatter={(value, name) => (
                              <span className="flex w-full items-center justify-between gap-3">
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className="h-2 w-2 rounded-sm"
                                    style={{ backgroundColor: chartConfig[String(name)]?.color }}
                                  />
                                  {chartConfig[String(name)]?.label ?? name}
                                </span>
                                <span className="font-semibold tabular-nums">{kgText(Number(value))}</span>
                              </span>
                            )}
                          />
                        }
                      />
                      {visibleCouriers.map((courier, index) => (
                        <Bar
                          key={courier.key}
                          dataKey={courier.key}
                          stackId="kg"
                          fill={courier.color}
                          radius={index === visibleCouriers.length - 1 ? [4, 4, 0, 0] : 0}
                          maxBarSize={36}
                        />
                      ))}
                    </BarChart>
                  </ChartContainer>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {view.rows.map((row) => {
                  const share = view.totalKg ? (row.kg / view.totalKg) * 100 : 0;
                  return (
                    <div
                      key={row.key}
                      className="rounded-lg border border-l-4 p-3.5"
                      style={{ borderLeftColor: row.color }}
                      data-testid={`card-weight-${row.key}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{row.label}</p>
                        <span className="text-xs tabular-nums text-muted-foreground">{share.toFixed(0)}%</span>
                      </div>
                      <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: row.color }}>
                        {kgText(row.kg)}
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: row.color }} />
                      </div>
                      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <dt className="text-muted-foreground">Shipments</dt>
                        <dd className="text-right font-medium tabular-nums">{row.count}</dd>
                        <dt className="text-muted-foreground">Avg / shipment</dt>
                        <dd className="text-right font-medium tabular-nums">{kgText(row.kg / row.count, 2)}</dd>
                        {row.domesticKg > 0 && row.internationalKg > 0 ? (
                          <>
                            <dt className="text-muted-foreground">Domestic</dt>
                            <dd className="text-right font-medium tabular-nums">{kgText(row.domesticKg)}</dd>
                            <dt className="text-muted-foreground">International</dt>
                            <dd className="text-right font-medium tabular-nums">{kgText(row.internationalKg)}</dd>
                          </>
                        ) : null}
                      </dl>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: typeof Scale;
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      <p className={cn("mt-1 truncate text-lg font-bold tabular-nums text-foreground", tone)}>{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
