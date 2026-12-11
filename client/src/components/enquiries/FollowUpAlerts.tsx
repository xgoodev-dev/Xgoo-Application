import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { BellRing, Check, ExternalLink, Loader2, Phone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  errorMessage,
  formatFollowUpWhen,
  isFollowUpDue,
  telHref,
  useEnquiryFollowUps,
  useFollowUpActions,
  type EnquiryFollowUpItem,
} from "@/lib/enquiry-follow-ups";
import { FollowUpDialog, SnoozeMenu } from "./FollowUpReminder";

const DISMISSED_KEY = "xgoo-follow-up-dismissed";
const MAX_CARDS = 3;

const alertKey = (item: EnquiryFollowUpItem) => `${item.id}@${item.followUpAt}`;

function readDismissed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(keys: Set<string>) {
  try {
    // Keep it small: only the latest 300 keys.
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(keys).slice(-300)));
  } catch {
    // storage full / private mode
  }
}

function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.18].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = i === 0 ? 880 : 1175;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.4);
    });
    window.setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Browsers may block audio until the page has been clicked.
  }
}

function systemNotify(item: EnquiryFollowUpItem) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.hasFocus()) return;
    const n = new Notification(`Follow up: ${item.senderName}`, {
      body: [item.senderPhone, item.followUpNote].filter(Boolean).join(" · "),
      tag: `follow-up-${item.id}`,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // ignore
  }
}

/**
 * Hub-wide reminder: when an enquiry follow-up comes due while the Hub is open, a card pops up
 * (top right) with Call, Done, Snooze and Open — plus a short chime. Mounted once in the Hub shell.
 */
export function FollowUpAlerts() {
  const { items, allowed } = useEnquiryFollowUps();
  const { active } = useHubStaff();
  const [, navigate] = useLocation();
  const [now, setNow] = useState(() => new Date());
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed());
  const notified = useRef<Set<string> | null>(null);

  // Follow-ups assigned to someone else don't pop up for you (they still show in the list).
  const mine = useMemo(
    () => items.filter((item) => !active || !item.assignedStaffId || item.assignedStaffId === active.id),
    [items, active],
  );

  // Tick every 20s, and wake exactly when the next follow-up comes due.
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const nowMs = Date.now();
    const next = mine
      .map((item) => new Date(item.followUpAt).getTime())
      .filter((ms) => ms > nowMs)
      .sort((a, b) => a - b)[0];
    if (!next) return;
    const wait = Math.min(next - nowMs + 250, 2 ** 31 - 1);
    const t = window.setTimeout(() => setNow(new Date()), wait);
    return () => window.clearTimeout(t);
  }, [mine, now]);

  const due = useMemo(
    () => mine.filter((item) => isFollowUpDue(item.followUpAt, now) && !dismissed.has(alertKey(item))),
    [mine, now, dismissed],
  );

  // Chime + desktop notification for follow-ups that become due while the Hub is open.
  useEffect(() => {
    if (!allowed) return;
    if (notified.current === null) {
      // First load: whatever is already due shows quietly.
      notified.current = new Set(due.map(alertKey));
      return;
    }
    const fresh = due.filter((item) => !notified.current!.has(alertKey(item)));
    if (!fresh.length) return;
    fresh.forEach((item) => notified.current!.add(alertKey(item)));
    chime();
    fresh.slice(0, 3).forEach(systemNotify);
  }, [due, allowed]);

  const dismiss = (item: EnquiryFollowUpItem) =>
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(alertKey(item));
      writeDismissed(next);
      return next;
    });
  const dismissAll = () =>
    setDismissed((prev) => {
      const next = new Set(prev);
      due.forEach((item) => next.add(alertKey(item)));
      writeDismissed(next);
      return next;
    });

  if (!allowed || due.length === 0) return null;
  const shown = due.slice(0, MAX_CARDS);
  const more = due.length - shown.length;

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-20 z-[60] flex flex-col items-end gap-2 sm:left-auto sm:right-4 sm:w-[380px]"
      aria-live="polite"
      data-testid="follow-up-alerts"
    >
      {shown.map((item) => (
        <AlertCard
          key={alertKey(item)}
          item={item}
          now={now}
          onDismiss={() => dismiss(item)}
          onOpen={() => {
            dismiss(item);
            navigate(`/enquiries?open=${encodeURIComponent(item.id)}`);
          }}
        />
      ))}
      {due.length > 1 ? (
        <div className="pointer-events-auto flex w-full items-center justify-between rounded-lg border bg-card/95 px-3 py-1.5 text-xs shadow-sm backdrop-blur">
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => navigate("/enquiries?view=follow-ups")}
          >
            {more > 0 ? `+${more} more due · ` : ""}View all follow-ups
          </button>
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={dismissAll}>
            Hide all
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AlertCard({
  item,
  now,
  onDismiss,
  onOpen,
}: {
  item: EnquiryFollowUpItem;
  now: Date;
  onDismiss: () => void;
  onOpen: () => void;
}) {
  const { toast } = useToast();
  const { markDone } = useFollowUpActions();
  const [dialogOpen, setDialogOpen] = useState(false);
  const tel = telHref(item.senderPhone);
  const overdueDays = Math.floor((now.getTime() - new Date(item.followUpAt).getTime()) / 86400_000);

  return (
    <div
      className={cn(
        "pointer-events-auto w-full overflow-hidden rounded-xl border bg-card shadow-lg animate-in slide-in-from-right-4 fade-in",
        overdueDays >= 1 ? "border-red-300 dark:border-red-500/40" : "border-primary/40",
      )}
      role="alert"
      data-testid={`alert-follow-up-${item.id}`}
    >
      <div className={cn("flex items-start gap-3 px-3.5 py-3", overdueDays >= 1 ? "bg-red-50/70 dark:bg-red-500/10" : "bg-orange-50/70 dark:bg-orange-500/10")}>
        <BellRing className={cn("mt-0.5 h-5 w-5 shrink-0", overdueDays >= 1 ? "text-red-600" : "text-primary")} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Follow-up due · {formatFollowUpWhen(item.followUpAt, item.followUpAllDay, now)}
          </p>
          <p className="truncate font-semibold">{item.senderName}</p>
          <p className="text-xs text-muted-foreground">
            {item.xgooOrderId || `#${item.requestNumber}`}
            {item.assignedStaffName ? ` · ${item.assignedStaffName}` : ""}
          </p>
          {item.followUpNote ? <p className="mt-1 line-clamp-2 text-sm">“{item.followUpNote}”</p> : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Hide this reminder"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t px-3 py-2.5">
        {tel ? (
          <Button asChild size="sm" className="h-8 flex-1">
            <a href={tel}>
              <Phone className="mr-1.5 h-3.5 w-3.5" />
              Call {item.senderPhone}
            </a>
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8"
          disabled={markDone.isPending}
          onClick={() =>
            markDone.mutate(
              { id: item.id },
              {
                onSuccess: () => toast({ title: "Follow-up done", description: item.senderName }),
                onError: (error) =>
                  toast({ title: "Could not mark done", description: errorMessage(error, "Try again"), variant: "destructive" }),
              },
            )
          }
        >
          {markDone.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
          Done
        </Button>
        <SnoozeMenu enquiry={item} onPickDate={() => setDialogOpen(true)} className="h-8" />
        <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onOpen} aria-label="Open enquiry">
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>
      <FollowUpDialog open={dialogOpen} onOpenChange={setDialogOpen} enquiry={item} />
    </div>
  );
}
