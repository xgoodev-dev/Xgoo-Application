import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { CheckCircle2, Circle, ClipboardList, Loader2, Plus, Trash2, Undo2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const TASKS: Record<string, string> = {
  packing: "Packing",
  handling: "Handling / processing",
  pickup: "Pickup",
  dispatch: "Dispatch / handover",
  follow_up: "Customer follow-up",
};

type Task = {
  id: string;
  task: string;
  staff_type: string;
  staff_id: string | null;
  staff_name: string | null;
  status: string;
  assigned_by_name: string | null;
  assigned_at: string | null;
  done_at: string | null;
  done_by_name: string | null;
};

type Person = { type: string; id: string; name: string; role?: string | null };

const when = (v: string | null) => (v ? format(new Date(v), "d MMM, h:mm a") : "");

/** Who packed / handled this shipment. Each task counts towards that person's performance. */
export function ShipmentStaffTasks({ shipmentId }: { shipmentId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const key = [`/api/shipments/${shipmentId}/staff-tasks`];
  const { data: tasks = [], isLoading } = useQuery<Task[]>({ queryKey: key });
  const { data: people } = useQuery<{ staff: Person[]; partners: Person[] }>({ queryKey: ["/api/hub-staff/assignees"] });
  const everyone = [...(people?.staff || []), ...(people?.partners || [])];
  const [task, setTask] = useState("packing");
  const [person, setPerson] = useState<string>("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const onError = (error: Error) => toast({ title: "Could not update", description: error.message, variant: "destructive" });

  const add = useMutation({
    mutationFn: async (done: boolean) => {
      const chosen = everyone.find((p) => `${p.type}:${p.id}` === person);
      return apiRequest("POST", `/api/shipments/${shipmentId}/staff-tasks`, {
        task,
        staffType: chosen?.type || "staff",
        staffId: chosen?.id || null,
        done,
      });
    },
    onSuccess: (_r, done) => {
      refresh();
      toast({ title: done ? `${TASKS[task]} recorded` : `${TASKS[task]} assigned` });
    },
    onError,
  });

  const update = useMutation({
    mutationFn: async (input: { id: string; status: "assigned" | "done" }) =>
      apiRequest("PATCH", `/api/staff-tasks/${input.id}`, { status: input.status }),
    onSuccess: refresh,
    onError,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => apiRequest("DELETE", `/api/staff-tasks/${id}`),
    onSuccess: refresh,
    onError,
  });

  return (
    <Card className="rounded-xl" data-testid="card-shipment-staff-tasks">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4 text-primary" />
          Team tasks
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Record who packed and handled this shipment. Each finished task counts on that person's Staff → Performance page.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : tasks.length ? (
          <ul className="divide-y rounded-lg border">
            {tasks.map((t) => {
              const done = t.status === "done";
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  {done ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm font-medium", done && "text-muted-foreground")}>
                      {TASKS[t.task] || t.task}
                      <span className="font-normal text-muted-foreground"> · {t.staff_name || "Unassigned"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {done
                        ? `Done by ${t.done_by_name || t.staff_name || "—"} · ${when(t.done_at)}`
                        : `Assigned${t.assigned_by_name ? ` by ${t.assigned_by_name}` : ""} · ${when(t.assigned_at)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {done ? (
                      <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: t.id, status: "assigned" })} disabled={update.isPending}>
                        <Undo2 className="mr-1 h-3.5 w-3.5" /> Reopen
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => update.mutate({ id: t.id, status: "done" })}
                        disabled={update.isPending}
                        data-testid={`button-task-done-${t.id}`}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Mark done
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground"
                      onClick={() => remove.mutate(t.id)}
                      aria-label="Remove task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No tasks yet.</p>
        )}

        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
          <Select value={task} onValueChange={setTask}>
            <SelectTrigger data-testid="select-task-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(TASKS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={person} onValueChange={setPerson}>
            <SelectTrigger data-testid="select-task-person">
              <SelectValue placeholder="Who?" />
            </SelectTrigger>
            <SelectContent>
              {everyone.map((p) => (
                <SelectItem key={`${p.type}:${p.id}`} value={`${p.type}:${p.id}`}>
                  {p.name}
                  {p.role ? ` · ${p.role}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => add.mutate(false)} disabled={add.isPending || !person} data-testid="button-task-assign">
            <Plus className="mr-1.5 h-4 w-4" /> Assign
          </Button>
          <Button onClick={() => add.mutate(true)} disabled={add.isPending || !person} data-testid="button-task-record-done">
            {add.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
            Done by them
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
