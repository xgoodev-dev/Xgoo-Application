import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Activity, Bike, Building2, ShieldCheck, UserRound } from "lucide-react";
import { HUB_ACTOR_LABELS, type HubActivity, type HubActorType } from "@shared/hub-staff";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  EmptyState,
  LoadingState,
  MobileCard,
  MobileField,
  PageSection,
  ResponsiveTable,
  TableSurface,
  Toolbar,
} from "@/components/layout/hub-page";
import { staffQuerySuffix, type ActorProgress } from "@/components/staff/StaffProfiles";
import { cn } from "@/lib/utils";

const ALL = "__all__";
const PERIODS = [
  { value: "1", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
];

const ACTOR_ICON: Record<string, typeof UserRound> = {
  staff: UserRound,
  pickup_partner: Bike,
  hub_account: Building2,
  command_admin: ShieldCheck,
};

function actorKey(type: string, id: string | null) {
  return `${type}:${id || ""}`;
}

/** Where an activity row links to, when the record has a page. */
export function activityHref(row: Pick<HubActivity, "entityType" | "entityId">) {
  if (!row.entityId) return null;
  switch (row.entityType) {
    case "shipment":
      return `/shipments/${row.entityId}`;
    case "consolidated_invoice":
      return `/invoices/consolidated/${row.entityId}`;
    case "quotation":
      return `/quotations/${row.entityId}/document`;
    default:
      return null;
  }
}

export function StaffActivity({
  storeId,
  actorFilter,
  onActorFilter,
}: {
  storeId: string | null;
  actorFilter: string | null;
  onActorFilter: (value: string | null) => void;
}) {
  const [days, setDays] = useState("7");
  const [type, setType] = useState<string>(ALL);

  const progress = useQuery<{ days: number; actors: ActorProgress[] }>({
    queryKey: [`/api/hub-staff/progress${staffQuerySuffix(storeId, { days })}`],
  });
  const [filterType, filterId] = actorFilter ? actorFilter.split(":") : [null, null];
  const activity = useQuery<HubActivity[]>({
    queryKey: [
      `/api/hub-staff/activity${staffQuerySuffix(storeId, {
        days,
        limit: 300,
        actorType: filterType || (type !== ALL ? type : undefined),
        actorId: filterId || undefined,
      })}`,
    ],
    refetchInterval: 30_000,
  });

  const actors = useMemo(
    () =>
      [...(progress.data?.actors || [])]
        .filter((row) => type === ALL || row.actorType === type)
        .sort((a, b) => b.total - a.total),
    [progress.data, type],
  );

  const grouped = useMemo(() => {
    const groups: Array<{ day: string; rows: HubActivity[] }> = [];
    for (const row of activity.data || []) {
      const day = row.createdAt ? format(new Date(row.createdAt), "EEE, d MMM yyyy") : "Unknown";
      const last = groups[groups.length - 1];
      if (last?.day === day) last.rows.push(row);
      else groups.push({ day, rows: [row] });
    }
    return groups;
  }, [activity.data]);

  return (
    <div className="space-y-4">
      <Toolbar>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={type}
          onValueChange={(value) => {
            setType(value);
            onActorFilter(null);
          }}
        >
          <SelectTrigger className="sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Everyone</SelectItem>
            <SelectItem value="staff">Staff</SelectItem>
            <SelectItem value="pickup_partner">Pickup partners</SelectItem>
            <SelectItem value="hub_account">Hub account</SelectItem>
            <SelectItem value="command_admin">Command admin</SelectItem>
          </SelectContent>
        </Select>
        <Select value={actorFilter || ALL} onValueChange={(value) => onActorFilter(value === ALL ? null : value)}>
          <SelectTrigger className="sm:w-56">
            <SelectValue placeholder="Anyone" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any person</SelectItem>
            {(progress.data?.actors || []).map((row) => (
              <SelectItem key={actorKey(row.actorType, row.actorId)} value={actorKey(row.actorType, row.actorId)}>
                {row.actorName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Toolbar>

      <PageSection
        title="Progress"
        description="What each person did in this period. Click a row to see only their actions."
        contentClassName={actors.length ? "p-0 sm:p-0" : undefined}
      >
        {progress.isLoading ? (
          <LoadingState rows={3} />
        ) : actors.length === 0 ? (
          <EmptyState compact icon={Activity} title="No activity yet" description="Bookings, status changes, invoices and pickups appear here as people work." />
        ) : (
          <ResponsiveTable
            className="max-md:p-3"
            table={
              <TableSurface className="rounded-none border-0 shadow-none">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Person</TableHead>
                      <TableHead className="text-right">Today</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Bookings</TableHead>
                      <TableHead className="text-right">Status updates</TableHead>
                      <TableHead className="text-right">Invoices</TableHead>
                      <TableHead className="text-right">Pickups</TableHead>
                      <TableHead>Last action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {actors.map((row) => {
                      const key = actorKey(row.actorType, row.actorId);
                      return (
                        <TableRow
                          key={key}
                          className={cn("cursor-pointer", actorFilter === key && "bg-primary/5")}
                          onClick={() => onActorFilter(actorFilter === key ? null : key)}
                        >
                          <TableCell>
                            <ActorName type={row.actorType} name={row.actorName} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{row.today}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">{row.total}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.bookings}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.statusChanges}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.invoices}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.pickups}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                            {row.lastActiveAt ? format(new Date(row.lastActiveAt), "d MMM, h:mm a") : "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableSurface>
            }
            cards={actors.map((row) => {
              const key = actorKey(row.actorType, row.actorId);
              return (
                <MobileCard
                  key={key}
                  selected={actorFilter === key}
                  onClick={() => onActorFilter(actorFilter === key ? null : key)}
                  title={<ActorName type={row.actorType} name={row.actorName} />}
                  badge={<span className="text-sm font-semibold tabular-nums">{row.total}</span>}
                >
                  <MobileField label="Today">{row.today}</MobileField>
                  <MobileField label="Bookings">{row.bookings}</MobileField>
                  <MobileField label="Status updates">{row.statusChanges}</MobileField>
                  <MobileField label="Pickups">{row.pickups}</MobileField>
                </MobileCard>
              );
            })}
          />
        )}
      </PageSection>

      <PageSection title="Activity log" description="Every change made in this store, newest first.">
        {activity.isLoading ? (
          <LoadingState rows={5} />
        ) : grouped.length === 0 ? (
          <EmptyState compact icon={Activity} title="Nothing in this period" />
        ) : (
          <div className="space-y-5">
            {grouped.map((group) => (
              <div key={group.day}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.day}</p>
                <ol className="space-y-1">
                  {group.rows.map((row) => (
                    <ActivityRow key={row.id} row={row} />
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </PageSection>
    </div>
  );
}

function ActorName({ type, name }: { type: string; name: string }) {
  const Icon = ACTOR_ICON[type] || UserRound;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          type === "pickup_partner" ? "bg-sky-500/10 text-sky-600" : "bg-primary/10 text-primary",
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-xs text-muted-foreground">{HUB_ACTOR_LABELS[type as HubActorType] || type}</span>
      </span>
    </span>
  );
}

export function ActivityRow({ row, showActor = true }: { row: HubActivity; showActor?: boolean }) {
  const href = activityHref(row);
  const time = row.createdAt ? format(new Date(row.createdAt), "h:mm a") : "";
  return (
    <li className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/50">
      <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{time}</span>
      <div className="min-w-0 flex-1 text-sm">
        {showActor ? (
          <span className="mr-1.5 font-medium">
            {row.actorName}
            {row.actorType === "pickup_partner" ? (
              <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-[10px]">
                Pickup
              </Badge>
            ) : null}
          </span>
        ) : null}
        <span className="text-muted-foreground">
          {href ? (
            <Link href={href} className="text-foreground underline-offset-2 hover:underline">
              {row.summary}
            </Link>
          ) : (
            row.summary
          )}
        </span>
      </div>
    </li>
  );
}
