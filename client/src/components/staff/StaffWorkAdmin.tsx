import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addMonths, format } from "date-fns";
import { Check, ChevronLeft, ChevronRight, Loader2, Plus, Tags, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ATTENDANCE_STYLES, dayTitle, type AttendanceDay } from "@/components/staff/AttendanceCalendar";
import { LEAVE_STATUS, TaskRow, type WorkTask } from "@/pages/my-work";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Assignee = { type: string; id: string; name: string; role?: string | null };
type Assignees = { staff: Assignee[]; partners: Assignee[] };

const DEFAULT_DEPARTMENTS: Record<string, string> = {
  packing: "Packing",
  pickup: "Pickup & delivery",
  operations: "Operations",
  sales: "Sales",
  marketing: "Marketing",
  accounts: "Accounts",
  management: "Management",
  customer_support: "Customer support",
};

const withBranch = (path: string, storeId: string | null) =>
  storeId ? `${path}${path.includes("?") ? "&" : "?"}branchId=${storeId}` : path;

function useAssignees(storeId: string | null) {
  return useQuery<Assignees>({ queryKey: [withBranch("/api/hub-staff/assignees", storeId)] });
}

/* =============================== Tasks ================================ */

export function StaffTasksAdmin({ storeId }: { storeId: string | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"open" | "done" | "all">("open");
  const [person, setPerson] = useState("all");
  const [department, setDepartment] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const { data: assignees } = useAssignees(storeId);
  const people = useMemo(() => [...(assignees?.staff || []), ...(assignees?.partners || [])], [assignees]);

  const params = new URLSearchParams({ status });
  if (person !== "all") params.set("staffId", person);
  if (department !== "all") params.set("department", department);
  const listKey = withBranch(`/api/hub-staff/tasks?${params}`, storeId);
  const { data: tasks, isLoading } = useQuery<Array<WorkTask & { staff_id: string | null }>>({ queryKey: [listKey] });
  const refresh = () => queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/hub-staff/tasks") });

  const update = useMutation({
    mutationFn: async (input: { id: string; status: string }) =>
      apiRequest("PATCH", `/api/hub-staff/tasks/${input.id}`, { status: input.status, branchId: storeId || undefined }),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast({ title: "Could not update", description: e.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => apiRequest("DELETE", withBranch(`/api/hub-staff/tasks/${id}`, storeId)),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
            <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="done">Done</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          <Select value={person} onValueChange={setPerson}>
            <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              {people.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={department} onValueChange={setDepartment}>
            <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All departments</SelectItem>
              {Object.entries(DEFAULT_DEPARTMENTS).map(([k, label]) => (
                <SelectItem key={k} value={k}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => setCreateOpen(true)} data-testid="button-new-task">
          <Plus className="mr-2 h-4 w-4" /> New task
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Bookings, enquiry updates, invoices and pickups are counted automatically. Use tasks for work the app can't see, such as
        sales calls, marketing posts, stock counts or office jobs. Packing and handling for a shipment are assigned on that shipment's page.
      </p>

      {isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : tasks?.length ? (
        <div className="grid gap-2 lg:grid-cols-2">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              department={task.department ? DEFAULT_DEPARTMENTS[task.department] || task.department : null}
              busy={update.isPending}
              onStatus={(s) => update.mutate({ id: task.id, status: s })}
              extra={
                <>
                  <span>· {task.staff_name || "Unassigned"}</span>
                  {task.status === "done" && task.done_at ? (
                    <span>· done {format(new Date(task.done_at), "d MMM, h:mm a")}{task.done_by_name ? ` by ${task.done_by_name}` : ""}</span>
                  ) : null}
                  <button
                    type="button"
                    className="ml-1 inline-flex items-center text-muted-foreground hover:text-destructive"
                    onClick={() => remove.mutate(task.id)}
                    aria-label="Delete task"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              }
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No tasks here.</p>
      )}

      <NewTaskDialog open={createOpen} onOpenChange={setCreateOpen} storeId={storeId} people={people} onCreated={() => void refresh()} />
    </div>
  );
}

function NewTaskDialog({
  open,
  onOpenChange,
  storeId,
  people,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  storeId: string | null;
  people: Assignee[];
  onCreated: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("none");
  const [department, setDepartment] = useState("none");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState("normal");
  const [notes, setNotes] = useState("");
  const create = useMutation({
    mutationFn: async () => {
      const person = people.find((p) => p.id === assignee);
      return apiRequest("POST", "/api/hub-staff/tasks", {
        branchId: storeId || undefined,
        title: title.trim(),
        department: department === "none" ? null : department,
        dueDate: dueDate || null,
        priority,
        notes: notes.trim() || null,
        staffType: person?.type === "pickup_partner" ? "pickup_partner" : "staff",
        staffId: person?.id || null,
      });
    },
    onSuccess: () => {
      toast({ title: "Task created" });
      setTitle("");
      setNotes("");
      setDueDate("");
      onCreated();
      onOpenChange(false);
    },
    onError: (e: Error) => toast({ title: "Could not create the task", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription>The person sees it under My work and marks it started or done.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Task</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Call 10 leads from yesterday's ad" data-testid="input-task-title" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Assign to</Label>
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger data-testid="select-task-assignee"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not assigned yet</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}{p.type === "pickup_partner" ? " (pickup)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Department</Label>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {Object.entries(DEFAULT_DEPARTMENTS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Due date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Details</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Optional" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => create.mutate()} disabled={create.isPending || title.trim().length < 2} data-testid="button-create-task">
            {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Create task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ========================= Attendance & leave ========================== */

type AttendancePerson = {
  actorType: string;
  actorId: string;
  name: string;
  role: string;
  departments: string[];
  days: AttendanceDay[];
  summary: { present: number; leave: number; absent: number; weekOff: number };
};
type LeaveRow = {
  id: string;
  actor_name: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  half_day: boolean;
  reason: string | null;
  status: string;
  reviewed_by_name: string | null;
  days: number;
};

export function StaffAttendanceAdmin({ storeId }: { storeId: string | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [leaveFilter, setLeaveFilter] = useState("pending");
  const [editing, setEditing] = useState<AttendancePerson | null>(null);
  const attKey = withBranch(`/api/hub-staff/attendance?month=${month}`, storeId);
  const leaveKey = withBranch(`/api/hub-staff/leave?status=${leaveFilter}`, storeId);
  const { data, isLoading } = useQuery<{
    today: string;
    people: AttendancePerson[];
    catalog: { departments: Record<string, string>; leaveTypes: Record<string, string> };
  }>({ queryKey: [attKey] });
  const { data: leaves } = useQuery<LeaveRow[]>({ queryKey: [leaveKey] });
  const departments = data?.catalog.departments || DEFAULT_DEPARTMENTS;
  const leaveTypes = data?.catalog.leaveTypes || {};

  const review = useMutation({
    mutationFn: async (input: { id: string; status: "approved" | "rejected" }) =>
      apiRequest("POST", `/api/hub-staff/leave/${input.id}/review`, { ...input, branchId: storeId || undefined }),
    onSuccess: (_r, input) => {
      toast({ title: input.status === "approved" ? "Leave approved" : "Leave rejected" });
      void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/hub-staff/leave") });
      void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/hub-staff/attendance") });
    },
    onError: (e: Error) => toast({ title: "Could not update", description: e.message, variant: "destructive" }),
  });

  const today = data?.today || format(new Date(), "yyyy-MM-dd");
  const todayCount = (data?.people || []).reduce(
    (acc, p) => {
      const d = p.days.find((x) => x.date === today);
      if (d?.status === "working" || d?.status === "present") acc.in += 1;
      else if (d?.status === "leave" || d?.status === "half_day_leave") acc.leave += 1;
      return acc;
    },
    { in: 0, leave: 0 },
  );

  return (
    <div className="space-y-4">
      {/* Leave requests */}
      <Card className="rounded-xl">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">Leave requests</CardTitle>
          <Select value={leaveFilter} onValueChange={setLeaveFilter}>
            <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {leaves?.length ? (
            <ul className="divide-y">
              {leaves.map((l) => (
                <li key={l.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {l.actor_name}
                      <span className="font-normal text-muted-foreground"> · {leaveTypes[l.leave_type] || l.leave_type} · {l.days} day{l.days === 1 ? "" : "s"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {format(new Date(`${l.from_date}T00:00:00`), "d MMM yyyy")}
                      {l.to_date !== l.from_date ? ` – ${format(new Date(`${l.to_date}T00:00:00`), "d MMM yyyy")}` : ""}
                      {l.half_day ? " (half day)" : ""}
                      {l.reason ? ` · ${l.reason}` : ""}
                    </p>
                  </div>
                  {l.status === "pending" ? (
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={review.isPending} onClick={() => review.mutate({ id: l.id, status: "approved" })}>
                        <Check className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: l.id, status: "rejected" })}>
                        <X className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  ) : (
                    <span className={cn("self-start rounded-full px-2 py-0.5 text-[11px] font-medium capitalize sm:self-center", LEAVE_STATUS[l.status])}>
                      {l.status}{l.reviewed_by_name ? ` · ${l.reviewed_by_name}` : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No {leaveFilter === "all" ? "" : leaveFilter} leave requests.</p>
          )}
        </CardContent>
      </Card>

      {/* Monthly register */}
      <Card className="overflow-hidden rounded-xl">
        <CardHeader className="flex flex-col gap-2 space-y-0 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Attendance register</CardTitle>
            <p className="text-xs text-muted-foreground">
              Today: {todayCount.in} in, {todayCount.leave} on leave. Hover a day for sign-in and sign-off times.
            </p>
          </div>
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
        <CardContent className="p-0">
          {isLoading ? (
            <Skeleton className="m-4 h-32" />
          ) : !data?.people.length ? (
            <p className="p-5 text-sm text-muted-foreground">No staff in this store yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-muted/40 text-muted-foreground">
                    <th className="sticky left-0 z-10 min-w-[180px] bg-muted/40 px-3 py-2 text-left font-medium">Person</th>
                    {data.people[0].days.map((d) => (
                      <th key={d.date} className={cn("w-7 px-0.5 py-2 text-center font-medium", d.date === today && "text-primary")}>
                        {Number(d.date.slice(8))}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-right font-medium">P</th>
                    <th className="px-2 py-2 text-right font-medium">L</th>
                    <th className="px-3 py-2 text-right font-medium">A</th>
                  </tr>
                </thead>
                <tbody>
                  {data.people.map((p) => (
                    <tr key={`${p.actorType}:${p.actorId}`} className="border-b last:border-0">
                      <td className="sticky left-0 z-10 bg-card px-3 py-2">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <button
                          type="button"
                          className="flex max-w-[170px] items-center gap-1 truncate text-[11px] text-muted-foreground hover:text-foreground"
                          onClick={() => setEditing(p)}
                          title="Set departments"
                        >
                          <Tags className="h-3 w-3 shrink-0" />
                          {p.departments.length ? p.departments.map((d) => departments[d] || d).join(", ") : "Set departments"}
                        </button>
                      </td>
                      {p.days.map((d) => (
                        <td key={d.date} className="px-0.5 py-2 text-center">
                          <span title={dayTitle(d)} className={cn("mx-auto block h-5 w-5 rounded", ATTENDANCE_STYLES[d.status].cell)} />
                        </td>
                      ))}
                      <td className="px-2 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-300">{p.summary.present}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-sky-700 dark:text-sky-300">{p.summary.leave}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-rose-700 dark:text-rose-300">{p.summary.absent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground">
            {(["present", "working", "leave", "half_day_leave", "absent", "week_off"] as const).map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className={cn("h-3 w-3 rounded", ATTENDANCE_STYLES[s].cell)} />
                {ATTENDANCE_STYLES[s].label}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      <DepartmentsDialog
        person={editing}
        departments={departments}
        storeId={storeId}
        onClose={() => setEditing(null)}
        onSaved={() => void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/hub-staff/attendance") })}
      />
    </div>
  );
}

function DepartmentsDialog({
  person,
  departments,
  storeId,
  onClose,
  onSaved,
}: {
  person: AttendancePerson | null;
  departments: Record<string, string>;
  storeId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [picked, setPicked] = useState<string[] | null>(null);
  const current = picked ?? person?.departments ?? [];
  const save = useMutation({
    mutationFn: async () =>
      apiRequest("PUT", "/api/hub-staff/departments", {
        branchId: storeId || undefined,
        actorType: person!.actorType,
        actorId: person!.actorId,
        departments: current,
      }),
    onSuccess: () => {
      toast({ title: "Departments saved" });
      onSaved();
      setPicked(null);
      onClose();
    },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog
      open={Boolean(person)}
      onOpenChange={(v) => {
        if (!v) {
          setPicked(null);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{person?.name}'s departments</DialogTitle>
          <DialogDescription>The kinds of work this person does. Used to group and filter tasks.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(departments).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm">
              <Checkbox
                checked={current.includes(key)}
                onCheckedChange={(v) => setPicked(v ? [...current, key] : current.filter((d) => d !== key))}
              />
              {label}
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

