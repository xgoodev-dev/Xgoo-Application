import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, startOfWeek } from "date-fns";
import {
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock,
  Inbox,
  LogIn,
  LogOut,
  MapPin,
  Package,
  Route,
  Truck,
  UserRound,
} from "lucide-react";
import { StatTile } from "@/components/layout/hub-page";
import {
  DateRangeFilter,
  dateFilterBounds,
  defaultDateFilter,
  DATE_PRESET_LABELS,
  type DateFilterValue,
} from "@/components/date-range-filter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Totals = {
  workMinutes: number;
  actions: number;
  enquiriesUpdated: number;
  confirmationsSent: number;
  shipmentsCreated: number;
  statusChanges: number;
  tasksDone: number;
  packed: number;
  pickupsCompleted: number;
  km: number;
  dutyMinutes: number;
  daysWorked: number;
};
type DayRow = Omit<Totals, "daysWorked"> & { date: string; firstIn: string | null; lastOut: string | null };
type EnquiryStats = { assigned: number; open: number; confirmed: number; converted: number; rejected: number };
type Task = {
  id: string;
  task: string;
  entity_label: string | null;
  entity_id: string;
  status: string;
  assigned_at: string | null;
  done_at: string | null;
};
type TeamRow = {
  actorType: string;
  actorId: string;
  name: string;
  role?: string | null;
  totals: Totals;
  enquiries: EnquiryStats;
  openTasks: number;
  todayIn: string | null;
  todayOut: string | null;
};
type Report = {
  days: DayRow[];
  totals: Totals;
  enquiries: EnquiryStats;
  openTasks: Task[];
  recentTasks: Task[];
};

const TASK_LABELS: Record<string, string> = {
  packing: "Packing",
  handling: "Handling",
  pickup: "Pickup",
  dispatch: "Dispatch",
  follow_up: "Follow-up",
};

export function hours(minutes: number) {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m`;
}
const time = (v: string | null) => (v ? format(new Date(v), "h:mm a") : "—");
const km = (v: number) => (v ? `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })} km` : "—");

function rangeParams(value: DateFilterValue) {
  const effective = value.preset === "all" ? { ...value, preset: "this_year" as const } : value;
  const { start, end } = dateFilterBounds(effective);
  const from = new Date(start ?? Date.now() - 7 * 86_400_000).toISOString();
  const to = new Date(end ?? Date.now()).toISOString();
  return `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
}

export function PeriodPicker({ value, onChange }: { value: DateFilterValue; onChange: (v: DateFilterValue) => void }) {
  return <DateRangeFilter value={value} onChange={(v) => onChange(v.preset === "all" ? { ...v, preset: "this_year" } : v)} />;
}

/* ------------------------------------------------------------------ */

export function StaffPerformance({ storeId }: { storeId: string | null }) {
  const [period, setPeriod] = useState<DateFilterValue>(() => defaultDateFilter("today"));
  const [open, setOpen] = useState<TeamRow | null>(null);
  const qs = `${rangeParams(period)}${storeId ? `&branchId=${storeId}` : ""}`;
  const { data, isLoading } = useQuery<{ today: string; people: TeamRow[] }>({
    queryKey: [`/api/hub-staff/team-performance?${qs}`],
    refetchInterval: 60_000,
  });
  const people = data?.people || [];
  const team = useMemo(
    () =>
      people.reduce(
        (acc, p) => {
          acc.minutes += p.totals.workMinutes;
          acc.shipments += p.totals.shipmentsCreated;
          acc.packed += p.totals.packed;
          acc.enquiries += p.totals.enquiriesUpdated;
          acc.km += p.totals.km;
          acc.signedIn += p.todayIn ? 1 : 0;
          return acc;
        },
        { minutes: 0, shipments: 0, packed: 0, enquiries: 0, km: 0, signedIn: 0 },
      ),
    [people],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Sign-in and sign-off times, hours, enquiries, shipments, packing and pickup kilometres for each person.
        </p>
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Signed in today" value={team.signedIn} icon={LogIn} loading={isLoading} />
        <StatTile label="Hours worked" value={hours(team.minutes)} hint={DATE_PRESET_LABELS[period.preset]} icon={Clock} loading={isLoading} />
        <StatTile label="Enquiries handled" value={team.enquiries} icon={Inbox} loading={isLoading} />
        <StatTile label="Shipments booked" value={team.shipments} icon={Truck} loading={isLoading} />
        <StatTile label="Parcels packed" value={team.packed} icon={Package} loading={isLoading} />
        <StatTile label="Pickup km" value={km(Math.round(team.km * 10) / 10)} icon={Route} loading={isLoading} />
      </div>

      <Card className="overflow-hidden rounded-xl">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : people.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No staff profiles or pickup partners in this store yet.</p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Person</TableHead>
                      <TableHead>Today</TableHead>
                      <TableHead className="text-right">Hours</TableHead>
                      <TableHead className="text-right">Enquiries</TableHead>
                      <TableHead className="text-right">Shipments</TableHead>
                      <TableHead className="text-right">Packed</TableHead>
                      <TableHead className="text-right">Tasks</TableHead>
                      <TableHead className="text-right">Pickups</TableHead>
                      <TableHead className="pr-4 text-right">Km</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {people.map((p) => (
                      <TableRow
                        key={`${p.actorType}:${p.actorId}`}
                        className="cursor-pointer"
                        onClick={() => setOpen(p)}
                        data-testid={`row-performance-${p.actorId}`}
                      >
                        <TableCell className="pl-4">
                          <PersonName row={p} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {p.todayIn ? (
                            <span>
                              {time(p.todayIn)} – {time(p.todayOut)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Not in</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{hours(p.totals.workMinutes)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {p.totals.enquiriesUpdated}
                          {p.enquiries.open ? <span className="text-xs text-muted-foreground"> ({p.enquiries.open} open)</span> : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{p.totals.shipmentsCreated}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.totals.packed}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {p.totals.tasksDone}
                          {p.openTasks ? <span className="text-xs text-amber-600"> +{p.openTasks}</span> : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{p.totals.pickupsCompleted || "—"}</TableCell>
                        <TableCell className="pr-4 text-right tabular-nums">{km(p.totals.km)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="divide-y md:hidden">
                {people.map((p) => (
                  <li key={`${p.actorType}:${p.actorId}`}>
                    <button type="button" className="w-full space-y-2 px-4 py-3 text-left" onClick={() => setOpen(p)}>
                      <div className="flex items-center justify-between gap-2">
                        <PersonName row={p} />
                        <span className="text-xs text-muted-foreground">
                          {p.todayIn ? `${time(p.todayIn)} – ${time(p.todayOut)}` : "Not in today"}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center text-xs">
                        <MiniStat label="Hours" value={hours(p.totals.workMinutes)} />
                        <MiniStat label="Enquiries" value={p.totals.enquiriesUpdated} />
                        <MiniStat label="Packed" value={p.totals.packed} />
                        <MiniStat
                          label={p.actorType === "pickup_partner" ? "Km" : "Shipments"}
                          value={p.actorType === "pickup_partner" ? km(p.totals.km) : p.totals.shipmentsCreated}
                        />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      <PersonPerformanceSheet
        person={open ? { actorType: open.actorType, actorId: open.actorId, name: open.name, role: open.role } : null}
        storeId={storeId}
        initialPeriod={period}
        onOpenChange={(v) => !v && setOpen(null)}
      />
    </div>
  );
}

function PersonName({ row }: { row: { name: string; role?: string | null; actorType: string } }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        {row.actorType === "pickup_partner" ? <Bike className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{row.name}</p>
        <p className="truncate text-xs text-muted-foreground">{row.role || (row.actorType === "pickup_partner" ? "Pickup partner" : "Staff")}</p>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md bg-muted/50 px-1.5 py-1">
      <p className="font-semibold tabular-nums">{value}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */

type Grouping = "day" | "week" | "month";

function groupRows(days: DayRow[], by: Grouping): DayRow[] {
  if (by === "day") return days;
  const map = new Map<string, DayRow>();
  for (const d of days) {
    const date = new Date(`${d.date}T00:00:00`);
    const key =
      by === "week" ? format(startOfWeek(date, { weekStartsOn: 1 }), "yyyy-MM-dd") : format(date, "yyyy-MM");
    const cur = map.get(key);
    if (!cur) {
      map.set(key, { ...d, date: key, firstIn: null, lastOut: null });
      continue;
    }
    cur.workMinutes += d.workMinutes;
    cur.actions += d.actions;
    cur.enquiriesUpdated += d.enquiriesUpdated;
    cur.confirmationsSent += d.confirmationsSent;
    cur.shipmentsCreated += d.shipmentsCreated;
    cur.statusChanges += d.statusChanges;
    cur.tasksDone += d.tasksDone;
    cur.packed += d.packed;
    cur.pickupsCompleted += d.pickupsCompleted;
    cur.km = Math.round((cur.km + d.km) * 10) / 10;
    cur.dutyMinutes += d.dutyMinutes;
  }
  return Array.from(map.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
}

function periodLabel(date: string, by: Grouping) {
  if (by === "month") return format(new Date(`${date}-01T00:00:00`), "MMM yyyy");
  if (by === "week") return `Week of ${format(new Date(`${date}T00:00:00`), "d MMM")}`;
  return format(new Date(`${date}T00:00:00`), "EEE, d MMM");
}

export function PersonPerformanceSheet({
  person,
  storeId,
  initialPeriod,
  onOpenChange,
}: {
  person: { actorType: string; actorId: string; name: string; role?: string | null } | null;
  storeId?: string | null;
  initialPeriod?: DateFilterValue;
  onOpenChange: (open: boolean) => void;
}) {
  const [period, setPeriod] = useState<DateFilterValue>(() => initialPeriod || defaultDateFilter("this_week"));
  const [grouping, setGrouping] = useState<Grouping>("day");
  const qs = person
    ? `actorType=${person.actorType}&actorId=${person.actorId}&${rangeParams(period)}${storeId ? `&branchId=${storeId}` : ""}`
    : "";
  const { data, isLoading } = useQuery<Report>({
    queryKey: [`/api/hub-staff/performance?${qs}`],
    enabled: Boolean(person),
  });
  const rows = useMemo(() => groupRows(data?.days || [], grouping), [data?.days, grouping]);
  const isPartner = person?.actorType === "pickup_partner";
  const t = data?.totals;

  return (
    <Sheet open={Boolean(person)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl" data-testid="sheet-staff-performance">
        {person ? (
          <>
            <SheetHeader className="space-y-3 border-b bg-muted/30 px-5 pb-4 pt-5 text-left">
              <div className="flex items-center gap-3 pr-8">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {isPartner ? <Bike className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
                </span>
                <div>
                  <SheetTitle className="text-xl">{person.name}</SheetTitle>
                  <SheetDescription>{person.role || (isPartner ? "Pickup partner" : "Staff")}</SheetDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PeriodPicker value={period} onChange={setPeriod} />
                <Select value={grouping} onValueChange={(v) => setGrouping(v as Grouping)}>
                  <SelectTrigger className="w-[130px]" data-testid="select-performance-grouping">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day">By day</SelectItem>
                    <SelectItem value="week">By week</SelectItem>
                    <SelectItem value="month">By month</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile label="Hours worked" value={hours(t?.workMinutes || 0)} hint={`${t?.daysWorked || 0} day(s)`} icon={Clock} loading={isLoading} />
                {isPartner ? (
                  <>
                    <StatTile label="Kilometres" value={km(t?.km || 0)} icon={Route} loading={isLoading} tone="primary" />
                    <StatTile label="Pickups done" value={t?.pickupsCompleted || 0} icon={MapPin} loading={isLoading} />
                    <StatTile label="Parcels packed" value={t?.packed || 0} icon={Package} loading={isLoading} />
                  </>
                ) : (
                  <>
                    <StatTile label="Enquiries handled" value={t?.enquiriesUpdated || 0} icon={Inbox} loading={isLoading} />
                    <StatTile label="Shipments booked" value={t?.shipmentsCreated || 0} icon={Truck} loading={isLoading} />
                    <StatTile label="Tasks done" value={t?.tasksDone || 0} hint={`${t?.packed || 0} packed`} icon={CheckCircle2} loading={isLoading} />
                  </>
                )}
              </div>

              {!isPartner && data ? (
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline">Enquiries assigned: {data.enquiries.assigned}</Badge>
                  <Badge variant="outline">Still open: {data.enquiries.open}</Badge>
                  <Badge variant="outline">Customer confirmed: {data.enquiries.confirmed}</Badge>
                  <Badge variant="outline">Converted: {data.enquiries.converted}</Badge>
                  <Badge variant="outline">Confirmations sent: {t?.confirmationsSent || 0}</Badge>
                  <Badge variant="outline">Status updates: {t?.statusChanges || 0}</Badge>
                </div>
              ) : null}

              <Card className="overflow-hidden rounded-xl">
                <CardContent className="p-0">
                  {isLoading ? (
                    <div className="space-y-2 p-4">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  ) : rows.length === 0 ? (
                    <p className="p-5 text-sm text-muted-foreground">No work recorded in this period.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="pl-4">{grouping === "day" ? "Day" : grouping === "week" ? "Week" : "Month"}</TableHead>
                            {grouping === "day" ? (
                              <>
                                <TableHead>
                                  <LogIn className="inline h-3.5 w-3.5" /> In
                                </TableHead>
                                <TableHead>
                                  <LogOut className="inline h-3.5 w-3.5" /> Out
                                </TableHead>
                              </>
                            ) : null}
                            <TableHead className="text-right">Hours</TableHead>
                            {isPartner ? (
                              <>
                                <TableHead className="text-right">Km</TableHead>
                                <TableHead className="text-right">Pickups</TableHead>
                              </>
                            ) : (
                              <>
                                <TableHead className="text-right">Enquiries</TableHead>
                                <TableHead className="text-right">Shipments</TableHead>
                              </>
                            )}
                            <TableHead className="text-right">Packed</TableHead>
                            <TableHead className="pr-4 text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((r) => (
                            <TableRow key={r.date}>
                              <TableCell className="whitespace-nowrap pl-4 font-medium">{periodLabel(r.date, grouping)}</TableCell>
                              {grouping === "day" ? (
                                <>
                                  <TableCell className="whitespace-nowrap tabular-nums">{time(r.firstIn)}</TableCell>
                                  <TableCell className="whitespace-nowrap tabular-nums">{time(r.lastOut)}</TableCell>
                                </>
                              ) : null}
                              <TableCell className="text-right tabular-nums">{hours(r.workMinutes)}</TableCell>
                              {isPartner ? (
                                <>
                                  <TableCell className="text-right tabular-nums">{km(r.km)}</TableCell>
                                  <TableCell className="text-right tabular-nums">{r.pickupsCompleted}</TableCell>
                                </>
                              ) : (
                                <>
                                  <TableCell className="text-right tabular-nums">{r.enquiriesUpdated}</TableCell>
                                  <TableCell className="text-right tabular-nums">{r.shipmentsCreated}</TableCell>
                                </>
                              )}
                              <TableCell className="text-right tabular-nums">{r.packed}</TableCell>
                              <TableCell className="pr-4 text-right tabular-nums text-muted-foreground">{r.actions}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                <TaskList title="Open tasks" icon={ClipboardList} tasks={data?.openTasks || []} empty="Nothing waiting." />
                <TaskList title="Finished in this period" icon={CheckCircle2} tasks={data?.recentTasks || []} empty="No finished tasks." done />
              </div>
              <p className="text-xs text-muted-foreground">
                In and Out are the first and last time this person was active in the app that day. Hours count time
                with the app open; breaks of more than 7 minutes aren't counted.
                {isPartner ? " Kilometres come from the partner app's GPS while on duty." : ""}
              </p>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function TaskList({
  title,
  icon: Icon,
  tasks,
  empty,
  done,
}: {
  title: string;
  icon: typeof ClipboardList;
  tasks: Task[];
  empty: string;
  done?: boolean;
}) {
  return (
    <section className="rounded-xl border bg-card">
      <header className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold">
        <Icon className="h-4 w-4 text-primary" />
        {title}
        <span className="ml-auto text-xs font-normal text-muted-foreground">{tasks.length}</span>
      </header>
      {tasks.length ? (
        <ul className="max-h-64 divide-y overflow-y-auto">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
              <a href={`/shipments/${task.entity_id}`} className="min-w-0 truncate hover:underline">
                <span className="font-medium">{TASK_LABELS[task.task] || task.task}</span>
                <span className="font-mono text-muted-foreground"> · {task.entity_label || "Shipment"}</span>
              </a>
              <span className={cn("shrink-0 text-xs", done ? "text-emerald-600" : "text-muted-foreground")}>
                {format(new Date((done ? task.done_at : task.assigned_at) || Date.now()), "d MMM, h:mm a")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
