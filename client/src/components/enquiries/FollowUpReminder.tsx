import { useEffect, useState } from "react";
import { addDays, format } from "date-fns";
import { AlarmClock, BellRing, CalendarClock, Check, Loader2, Phone, Trash2 } from "lucide-react";
import type { BookingRequest } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ALL_DAY_HOUR,
  atLocalHour,
  errorMessage,
  followUpBucket,
  formatFollowUpWhen,
  hasOpenFollowUp,
  SNOOZE_OPTIONS,
  telHref,
  useFollowUpActions,
  type FollowUpFields,
} from "@/lib/enquiry-follow-ups";

const QUICK_DATES: Array<{ label: string; days: number }> = [
  { label: "Tomorrow", days: 1 },
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
  { label: "2 weeks", days: 14 },
  { label: "1 month", days: 30 },
];

function toDateInput(d: Date) {
  return format(d, "yyyy-MM-dd");
}

/** Set or reschedule the follow-up on an enquiry: date, optional time, short note. */
export function FollowUpDialog({
  open,
  onOpenChange,
  enquiry,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enquiry: FollowUpFields | null;
  onSaved?: (next: BookingRequest) => void;
}) {
  const { toast } = useToast();
  const { setFollowUp } = useFollowUpActions();
  const [date, setDate] = useState("");
  const [withTime, setWithTime] = useState(false);
  const [time, setTime] = useState("11:00");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open || !enquiry) return;
    const existing = hasOpenFollowUp(enquiry) && enquiry.followUpAt ? new Date(enquiry.followUpAt) : null;
    const base = existing && existing.getTime() > Date.now() ? existing : addDays(new Date(), 1);
    setDate(toDateInput(base));
    setWithTime(Boolean(existing && !enquiry.followUpAllDay));
    setTime(existing && !enquiry.followUpAllDay ? format(existing, "HH:mm") : "11:00");
    setNote(hasOpenFollowUp(enquiry) ? enquiry.followUpNote || "" : "");
  }, [open, enquiry]);

  const dueAt = (() => {
    if (!date) return null;
    const [y, m, d] = date.split("-").map(Number);
    if (!y || !m || !d) return null;
    const day = new Date(y, m - 1, d);
    if (!withTime) return atLocalHour(day, ALL_DAY_HOUR);
    const [hh, mm] = time.split(":").map(Number);
    return atLocalHour(day, hh || 0, mm || 0);
  })();
  const inPast = Boolean(dueAt && withTime && dueAt.getTime() < Date.now() - 60_000);

  const save = () => {
    if (!enquiry || !dueAt) return;
    setFollowUp.mutate(
      { id: enquiry.id, at: dueAt, allDay: !withTime, note: note.trim() || null },
      {
        onSuccess: (next) => {
          toast({
            title: "Follow-up set",
            description: `${enquiry.senderName} · ${formatFollowUpWhen(dueAt, !withTime)}. You'll get a reminder in the Hub when it's due.`,
          });
          onSaved?.(next);
          onOpenChange(false);
        },
        onError: (error) =>
          toast({ title: "Could not set the follow-up", description: errorMessage(error, "Try again"), variant: "destructive" }),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="dialog-follow-up">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-primary" />
            {enquiry && hasOpenFollowUp(enquiry) ? "Reschedule follow-up" : "Set follow-up"}
          </DialogTitle>
          <DialogDescription>
            {enquiry ? `${enquiry.senderName} · ${enquiry.xgooOrderId || `#${enquiry.requestNumber}`}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DATES.map((q) => {
              const value = toDateInput(addDays(new Date(), q.days));
              return (
                <Button
                  key={q.label}
                  type="button"
                  size="sm"
                  variant={date === value ? "default" : "outline"}
                  className="h-8 rounded-full"
                  onClick={() => setDate(value)}
                >
                  {q.label}
                </Button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="follow-up-date">Date</Label>
              <Input
                id="follow-up-date"
                type="date"
                value={date}
                min={toDateInput(new Date())}
                onChange={(e) => setDate(e.target.value)}
                data-testid="input-follow-up-date"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="follow-up-time">Time</Label>
                <Switch checked={withTime} onCheckedChange={setWithTime} aria-label="Set a time" />
              </div>
              <Input
                id="follow-up-time"
                type="time"
                value={time}
                disabled={!withTime}
                onChange={(e) => setTime(e.target.value)}
                data-testid="input-follow-up-time"
              />
            </div>
          </div>
          <p className={cn("text-xs", inPast ? "text-destructive" : "text-muted-foreground")}>
            {inPast
              ? "That time has already passed — the reminder will show straight away."
              : withTime
                ? "You'll be reminded at this time."
                : `No time: you'll be reminded at ${ALL_DAY_HOUR}:00 AM that day.`}
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="follow-up-note">Note (optional)</Label>
            <Textarea
              id="follow-up-note"
              rows={2}
              maxLength={500}
              placeholder='e.g. "Needs pickup on the 20th — confirm weight and price"'
              value={note}
              onChange={(e) => setNote(e.target.value)}
              data-testid="input-follow-up-note"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={!dueAt || setFollowUp.isPending} data-testid="button-save-follow-up">
            {setFollowUp.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <AlarmClock className="mr-2 h-4 w-4" />}
            Save follow-up
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Snooze" dropdown: quick reschedule choices plus "Pick a date…". */
export function SnoozeMenu({
  enquiry,
  onPickDate,
  onSaved,
  size = "sm",
  className,
  label = "Snooze",
}: {
  enquiry: FollowUpFields;
  onPickDate: () => void;
  onSaved?: (next: BookingRequest) => void;
  size?: "sm" | "default";
  className?: string;
  label?: string;
}) {
  const { toast } = useToast();
  const { setFollowUp } = useFollowUpActions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size={size} className={className} disabled={setFollowUp.isPending}>
          {setFollowUp.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <AlarmClock className="mr-1.5 h-3.5 w-3.5" />}
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Remind me again</DropdownMenuLabel>
        {SNOOZE_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.label}
            onClick={() => {
              const next = option.at();
              setFollowUp.mutate(
                { id: enquiry.id, at: next.at, allDay: next.allDay },
                {
                  onSuccess: (updated) => {
                    toast({ title: "Snoozed", description: `${enquiry.senderName} · ${formatFollowUpWhen(next.at, next.allDay)}` });
                    onSaved?.(updated);
                  },
                  onError: (error) =>
                    toast({ title: "Could not snooze", description: errorMessage(error, "Try again"), variant: "destructive" }),
                },
              );
            }}
          >
            {option.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onPickDate}>
          <CalendarClock className="mr-2 h-4 w-4" />
          Pick a date…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const bucketTone = {
  overdue: "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
  today: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  upcoming: "border-border bg-muted/50 text-muted-foreground",
} as const;

/** Small chip for list rows: "Follow up · Tomorrow, 11:00 AM" (red when overdue). */
export function FollowUpChip({ enquiry, className }: { enquiry: FollowUpFields; className?: string }) {
  if (!hasOpenFollowUp(enquiry) || !enquiry.followUpAt) return null;
  const bucket = followUpBucket(enquiry.followUpAt);
  const due = new Date(enquiry.followUpAt).getTime() <= Date.now();
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
        bucketTone[bucket],
        className,
      )}
      title={enquiry.followUpNote || undefined}
      data-testid={`chip-follow-up-${enquiry.id}`}
    >
      {due ? <BellRing className="h-3 w-3 shrink-0" /> : <CalendarClock className="h-3 w-3 shrink-0" />}
      <span className="truncate">{formatFollowUpWhen(enquiry.followUpAt, enquiry.followUpAllDay)}</span>
    </span>
  );
}

/** Follow-up block in the enquiry detail sheet. */
export function EnquiryFollowUpReminderCard({
  request,
  onUpdated,
}: {
  request: BookingRequest;
  onUpdated: (next: BookingRequest) => void;
}) {
  const { toast } = useToast();
  const { markDone, clear } = useFollowUpActions();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [outcome, setOutcome] = useState("");
  const open = hasOpenFollowUp(request) && request.followUpAt;
  const bucket = open ? followUpBucket(request.followUpAt!) : null;
  const tel = telHref(request.senderPhone);

  useEffect(() => setOutcome(""), [request.id]);

  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3",
        bucket === "overdue" && "border-red-200 bg-red-50/60 dark:border-red-500/30 dark:bg-red-500/10",
        bucket === "today" && "border-orange-200 bg-orange-50/60 dark:border-orange-500/30 dark:bg-orange-500/10",
        (!bucket || bucket === "upcoming") && "bg-card",
      )}
      data-testid="card-enquiry-follow-up"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="h-4 w-4 text-primary" />
            Follow-up
            {bucket === "overdue" ? <span className="text-xs font-medium text-red-600">Overdue</span> : null}
            {bucket === "today" ? <span className="text-xs font-medium text-orange-600">Today</span> : null}
          </p>
          {open ? (
            <>
              <p className="text-sm">{formatFollowUpWhen(request.followUpAt!, request.followUpAllDay)}</p>
              {request.followUpNote ? <p className="mt-0.5 text-xs text-muted-foreground">“{request.followUpNote}”</p> : null}
              {request.followUpSetByName ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground">Set by {request.followUpSetByName}</p>
              ) : null}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {request.followUpDoneAt
                ? `Last follow-up done ${format(new Date(request.followUpDoneAt), "d MMM, h:mm a")}${request.followUpDoneByName ? ` by ${request.followUpDoneByName}` : ""}.`
                : "Customer asked to be called back later? Set a date and the Hub will remind you."}
            </p>
          )}
        </div>
        {!open ? (
          <Button type="button" size="sm" onClick={() => setDialogOpen(true)} data-testid="button-set-follow-up">
            <AlarmClock className="mr-1.5 h-3.5 w-3.5" />
            Set follow-up
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-3 space-y-2">
          <Input
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder="Outcome (optional) — saved to call notes"
            className="h-9"
            maxLength={1000}
          />
          <div className="flex flex-wrap gap-2">
            {tel ? (
              <Button asChild size="sm" variant="outline">
                <a href={tel}>
                  <Phone className="mr-1.5 h-3.5 w-3.5" />
                  Call
                </a>
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={markDone.isPending}
              onClick={() =>
                markDone.mutate(
                  { id: request.id, outcome: outcome.trim() || null },
                  {
                    onSuccess: (next) => {
                      toast({ title: "Follow-up done" });
                      setOutcome("");
                      onUpdated(next);
                    },
                    onError: (error) =>
                      toast({ title: "Could not mark done", description: errorMessage(error, "Try again"), variant: "destructive" }),
                  },
                )
              }
              data-testid="button-follow-up-done"
            >
              {markDone.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
              Mark done
            </Button>
            <SnoozeMenu enquiry={request} onPickDate={() => setDialogOpen(true)} onSaved={onUpdated} />
            <Button type="button" size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
              <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              disabled={clear.isPending}
              onClick={() =>
                clear.mutate(
                  { id: request.id },
                  {
                    onSuccess: (next) => onUpdated(next),
                    onError: (error) =>
                      toast({ title: "Could not remove", description: errorMessage(error, "Try again"), variant: "destructive" }),
                  },
                )
              }
              aria-label="Remove follow-up"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      <FollowUpDialog open={dialogOpen} onOpenChange={setDialogOpen} enquiry={request} onSaved={onUpdated} />
    </div>
  );
}
