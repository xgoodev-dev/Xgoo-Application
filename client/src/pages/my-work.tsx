import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addMonths, format, formatDistanceToNowStrict } from "date-fns";
import {
  BarChart3,
  Briefcase,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  Clock,
  Loader2,
  LogIn,
  LogOut,
  Play,
  Sparkles,
} from "lucide-react";
import { EmptyState, PageHeader, PageShell, StatTile } from "@/components/layout/hub-page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AttendanceCalendar, type AttendanceDay } from "@/components/staff/AttendanceCalendar";
import { PersonPerformanceSheet, hours } from "@/components/staff/StaffPerformance";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export type WorkTask = {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_label: string | null;
  task: string;
  title: string | null;
  department: string | null;
  due_date: string | null;
  priority: string;
  staff_name: string | null;
  status: string;
  notes: string | null;
  update_note: string | null;
  assigned_by_name: string | null;
  assigned_at: string | null;
  started_at: string | null;
  done_at: string | null;
  done_by_name: string | null;
};
type Leave = {
  id: string;
  actor_name: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  half_day: boolean;
  reason: string | null;
  status: string;
  reviewed_by_name: string | null;
  review_note: string | null;
  days: number;
};
type WorkData = {
  me: { type: string; id: string; name: string };
  departments: string[];
  today: AttendanceDay;
  tasks: WorkTask[];
  doneTasks: WorkTask[];
  leaves: Leave[];
  activityToday: Array<{ id: string; summary: string; createdAt: string }>;
  catalog: { departments: Record<string, string>; leaveTypes: Record<string, string> };
};

const SHIPMENT_TASKS: Record<string, string> = {
  packing: "Packing",
  handling: "Handling / processing",
  pickup: "Pickup",
  dispatch: "Dispatch / handover",
  follow_up: "Customer follow-up",
};

export function taskTitle(task: WorkTask) {
  if (task.entity_type === "shipment") return `${SHIPMENT_TASKS[task.task] || task.task} · ${task.entity_label || "Shipment"}`;
  return task.title || "Task";
}

export const LEAVE_STATUS: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  approved: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  rejected: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  cancelled: "bg-muted text-muted-foreground",
};

const time = (v: string | null | undefined) => (v ? format(new Date(v), "h:mm a") : "—");
const today = () => format(new Date(), "yyyy-MM-dd");

export default function MyWorkPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);

  const { data, isLoading, error } = useQuery<WorkData>({ queryKey: ["/api/hub-staff/me/work"], refetchInterval: 60_000 });
  const { data: attendance } = useQuery<{ days: AttendanceDay[]; summary: { present: number; leave: number; absent: number; weekOff: number } }>({
    queryKey: [`/api/hub-staff/me/attendance?month=${month}`],
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/hub-staff/me/work"] });
    void queryClient.invalidateQueries({ queryKey: [`/api/hub-staff/me/attendance?month=${month}`] });
  };
  const onError = (e: Error) => toast({ title: "Something went wrong", description: e.message, variant: "destructive" });

  const clock = useMutation({
    mutationFn: async (kind: "in" | "out") => apiRequest("POST", "/api/hub-staff/me/clock", { kind }),
    onSuccess: (_r, kind) => {
      refresh();
      toast({ title: kind === "in" ? "Day started — have a good one!" : "Day ended. See you tomorrow!" });
    },
    onError,
  });

  const taskUpdate = useMutation({
    mutationFn: async (input: { id: string; status: "assigned" | "in_progress" | "done"; note?: string }) =>
      apiRequest("PATCH", `/api/hub-staff/me/tasks/${input.id}`, input),
    onSuccess: (_r, input) => {
      refresh();
      if (input.status === "done") toast({ title: "Task done ✅" });
    },
    onError,
  });

  const cancelLeave = useMutation({
    mutationFn: async (id: string) => apiRequest("POST", `/api/hub-staff/me/leave/${id}/cancel`, {}),
    onSuccess: () => {
      refresh();
      toast({ title: "Leave request cancelled" });
    },
    onError,
  });

  if (error) {
    return (
      <PageShell>
        <PageHeader title="My work" icon={Briefcase} />
        <EmptyState
          title={/404/.test((error as Error).message) ? "The server needs a restart" : "Sign in to your staff profile"}
          description={
            /404/.test((error as Error).message)
              ? "This page is new and the running server doesn't have it yet. Restart the server and reload."
              : (error as Error).message
          }
        />
      </PageShell>
    );
  }

  const t = data?.today;
  const startedToday = Boolean(t?.checkIn);
  const endedToday = Boolean(t?.checkOut) && t?.status !== "working";
  const departments = data?.departments || [];
  const deptName = (d: string | null) => (d ? data?.catalog.departments[d] || d : null);

  return (
    <PageShell>
      <PageHeader
        title={data ? `Hi ${data.me.name.split(" ")[0]} 👋` : "My work"}
        icon={Briefcase}
        description={
          departments.length
            ? `Your areas: ${departments.map((d) => deptName(d)).join(", ")}`
            : "Your day, your tasks, attendance and leave."
        }
        actions={
          <Button variant="outline" onClick={() => setStatsOpen(true)} disabled={!data} data-testid="button-my-performance">
            <BarChart3 className="mr-2 h-4 w-4" /> My performance
          </Button>
        }
      />

      {/* Today */}
      <Card className="rounded-xl">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-4">
            <span
              className={cn(
                "flex h-12 w-12 items-center justify-center rounded-full",
                startedToday && !endedToday ? "bg-emerald-500/15 text-emerald-600" : "bg-muted text-muted-foreground",
              )}
            >
              <Clock className="h-6 w-6" />
            </span>
            <div>
              <p className="text-sm text-muted-foreground">{format(new Date(), "EEEE, d MMMM")}</p>
              {isLoading ? (
                <Skeleton className="mt-1 h-6 w-48" />
              ) : startedToday ? (
                <p className="text-lg font-semibold">
                  {endedToday ? `Worked ${time(t?.checkIn)} – ${time(t?.checkOut)}` : `Working since ${time(t?.checkIn)}`}
                </p>
              ) : t?.status === "leave" ? (
                <p className="text-lg font-semibold">You're on leave today</p>
              ) : (
                <p className="text-lg font-semibold">You haven't started your day</p>
              )}
              {t?.activeMinutes ? <p className="text-xs text-muted-foreground">Active in the app: {hours(t.activeMinutes)}</p> : null}
            </div>
          </div>
          <div className="flex gap-2">
            {!startedToday || endedToday ? (
              <Button
                size="lg"
                className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700 sm:flex-none"
                onClick={() => clock.mutate("in")}
                disabled={clock.isPending || isLoading}
                data-testid="button-start-day"
              >
                {clock.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
                {endedToday ? "Resume day" : "Start my day"}
              </Button>
            ) : (
              <Button
                size="lg"
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => clock.mutate("out")}
                disabled={clock.isPending}
                data-testid="button-end-day"
              >
                {clock.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}
                End my day
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        {/* Tasks */}
        <Card className="rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-primary" /> My tasks
            </CardTitle>
            <span className="text-xs text-muted-foreground">{data?.tasks.length || 0} open</span>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : data?.tasks.length ? (
              data.tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  department={deptName(task.department)}
                  busy={taskUpdate.isPending}
                  onStatus={(status, note) => taskUpdate.mutate({ id: task.id, status, note })}
                />
              ))
            ) : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No open tasks. Your admin can assign tasks from Staff → Tasks, and packing or handling from a shipment's page.
              </p>
            )}
            {data?.doneTasks.length ? (
              <details className="pt-2">
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Recently finished ({data.doneTasks.length})</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {data.doneTasks.map((task) => (
                    <li key={task.id} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span className="truncate">{taskTitle(task)}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{task.done_at ? format(new Date(task.done_at), "d MMM, h:mm a") : ""}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </CardContent>
        </Card>

        {/* Auto-tracked */}
        <Card className="rounded-xl">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" /> Recorded automatically today
            </CardTitle>
            <p className="text-xs text-muted-foreground">Bookings, enquiry updates, invoices and pickups you do in the app count on their own.</p>
          </CardHeader>
          <CardContent>
            {data?.activityToday.length ? (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {data.activityToday.map((a) => (
                  <li key={a.id} className="flex gap-2 text-sm">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                    <span className="min-w-0 flex-1 truncate">{a.summary}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{time(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing yet today.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        {/* Attendance */}
        <Card className="rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4 text-primary" /> Attendance
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setMonth(format(addMonths(new Date(`${month}-01T00:00:00`), -1), "yyyy-MM"))} aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="w-24 text-center text-sm font-medium">{format(new Date(`${month}-01T00:00:00`), "MMM yyyy")}</span>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={() => setMonth(format(addMonths(new Date(`${month}-01T00:00:00`), 1), "yyyy-MM"))}
                disabled={month >= format(new Date(), "yyyy-MM")}
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="Present" value={attendance?.summary.present ?? "—"} tone="success" />
              <StatTile label="Leave" value={attendance?.summary.leave ?? "—"} tone="primary" />
              <StatTile label="Absent" value={attendance?.summary.absent ?? "—"} tone="danger" />
            </div>
            {attendance ? <AttendanceCalendar days={attendance.days} /> : <Skeleton className="h-48 w-full" />}
          </CardContent>
        </Card>

        {/* Leave */}
        <Card className="rounded-xl">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarPlus className="h-4 w-4 text-primary" /> Leave
            </CardTitle>
            <Button size="sm" onClick={() => setLeaveOpen(true)} disabled={!data} data-testid="button-request-leave">
              Request leave
            </Button>
          </CardHeader>
          <CardContent>
            {data?.leaves.length ? (
              <ul className="divide-y">
                {data.leaves.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">
                        {data.catalog.leaveTypes[l.leave_type] || l.leave_type}
                        <span className="font-normal text-muted-foreground"> · {l.days} day{l.days === 1 ? "" : "s"}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(`${l.from_date}T00:00:00`), "d MMM")}
                        {l.to_date !== l.from_date ? ` – ${format(new Date(`${l.to_date}T00:00:00`), "d MMM yyyy")}` : format(new Date(`${l.from_date}T00:00:00`), " yyyy")}
                        {l.half_day ? " (half day)" : ""}
                      </p>
                      {l.review_note ? <p className="mt-0.5 text-xs italic text-muted-foreground">“{l.review_note}” — {l.reviewed_by_name}</p> : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", LEAVE_STATUS[l.status])}>{l.status}</span>
                      {l.status === "pending" || (l.status === "approved" && l.from_date > today()) ? (
                        <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => cancelLeave.mutate(l.id)}>
                          Cancel
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No leave requested yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {data ? (
        <LeaveDialog
          open={leaveOpen}
          onOpenChange={setLeaveOpen}
          leaveTypes={data.catalog.leaveTypes}
          onDone={() => {
            setLeaveOpen(false);
            refresh();
          }}
        />
      ) : null}
      <PersonPerformanceSheet
        person={statsOpen && data ? { actorType: data.me.type, actorId: data.me.id, name: data.me.name } : null}
        onOpenChange={setStatsOpen}
      />
    </PageShell>
  );
}

export function TaskRow({
  task,
  department,
  busy,
  onStatus,
  extra,
}: {
  task: WorkTask;
  department: string | null;
  busy: boolean;
  onStatus: (status: "assigned" | "in_progress" | "done", note?: string) => void;
  extra?: React.ReactNode;
}) {
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const overdue = task.due_date && task.due_date < today() && task.status !== "done";
  const StatusIcon = task.status === "done" ? CheckCircle2 : task.status === "in_progress" ? CircleDot : Circle;
  return (
    <div className="rounded-lg border p-3" data-testid={`task-${task.id}`}>
      <div className="flex items-start gap-3">
        <StatusIcon
          className={cn(
            "mt-0.5 h-5 w-5 shrink-0",
            task.status === "done" ? "text-emerald-600" : task.status === "in_progress" ? "text-amber-500" : "text-muted-foreground",
          )}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium">
            {task.entity_type === "shipment" ? (
              <a href={`/shipments/${task.entity_id}`} className="hover:underline">
                {taskTitle(task)}
              </a>
            ) : (
              taskTitle(task)
            )}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {department ? <Badge variant="secondary" className="font-normal">{department}</Badge> : null}
            {task.priority === "high" ? <Badge className="bg-rose-600 font-normal hover:bg-rose-600">High priority</Badge> : null}
            {task.due_date ? (
              <span className={cn(overdue && "font-medium text-rose-600")}>
                Due {format(new Date(`${task.due_date}T00:00:00`), "d MMM")}
                {overdue ? " (overdue)" : ""}
              </span>
            ) : null}
            {task.status === "in_progress" && task.started_at ? (
              <span>Started {formatDistanceToNowStrict(new Date(task.started_at), { addSuffix: true })}</span>
            ) : null}
            {task.assigned_by_name ? <span>· from {task.assigned_by_name}</span> : null}
            {extra}
          </div>
          {task.notes ? <p className="text-xs text-muted-foreground">{task.notes}</p> : null}
          {task.update_note ? <p className="text-xs italic text-muted-foreground">Update: {task.update_note}</p> : null}
        </div>
      </div>
      {task.status !== "done" ? (
        <div className="mt-2.5 space-y-2 pl-8">
          {showNote ? (
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="What was done / where it stands" />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {task.status === "assigned" ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onStatus("in_progress", note || undefined)}>
                <Play className="mr-1 h-3.5 w-3.5" /> Start
              </Button>
            ) : null}
            <Button size="sm" disabled={busy} onClick={() => onStatus("done", note || undefined)} data-testid={`button-task-complete-${task.id}`}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Mark done
            </Button>
            {showNote ? (
              task.status === "in_progress" ? (
                <Button size="sm" variant="ghost" disabled={busy || !note.trim()} onClick={() => onStatus("in_progress", note)}>
                  Save update
                </Button>
              ) : null
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setShowNote(true)}>
                Add update
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LeaveDialog({
  open,
  onOpenChange,
  leaveTypes,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leaveTypes: Record<string, string>;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [type, setType] = useState("casual");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState("");
  const submit = useMutation({
    mutationFn: async () =>
      apiRequest("POST", "/api/hub-staff/me/leave", { leaveType: type, fromDate: from, toDate: halfDay ? from : to, halfDay, reason: reason.trim() || null }),
    onSuccess: () => {
      toast({ title: "Leave requested", description: "Your admin will approve or reject it." });
      setReason("");
      onDone();
    },
    onError: (e: Error) => toast({ title: "Could not request leave", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request leave</DialogTitle>
          <DialogDescription>Your store admin gets the request and can approve or reject it.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger data-testid="select-leave-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(leaveTypes).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label htmlFor="half-day" className="cursor-pointer">Half day</Label>
            <Switch id="half-day" checked={halfDay} onCheckedChange={setHalfDay} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{halfDay ? "Date" : "From"}</Label>
              <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} data-testid="input-leave-from" />
            </div>
            {!halfDay ? (
              <div className="space-y-1.5">
                <Label>To</Label>
                <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} data-testid="input-leave-to" />
              </div>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Optional" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending || !from} data-testid="button-submit-leave">
            {submit.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

