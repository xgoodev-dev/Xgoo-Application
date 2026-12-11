import { useEffect, useMemo, useState } from "react";
import { BellRing, CalendarClock, Check, Clock, ExternalLink, Loader2, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/hub-page";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  errorMessage,
  followUpBucket,
  formatFollowUpWhen,
  isFollowUpDue,
  telHref,
  useEnquiryFollowUps,
  useFollowUpActions,
  type EnquiryFollowUpItem,
  type FollowUpBucket,
} from "@/lib/enquiry-follow-ups";
import { FollowUpDialog, SnoozeMenu } from "./FollowUpReminder";

const SECTIONS: Array<{ key: FollowUpBucket; title: string; tone: string; empty: string }> = [
  { key: "overdue", title: "Overdue", tone: "text-red-600 dark:text-red-400", empty: "Nothing overdue." },
  { key: "today", title: "Today", tone: "text-primary", empty: "No follow-ups for today." },
  { key: "upcoming", title: "Upcoming", tone: "text-muted-foreground", empty: "Nothing scheduled yet." },
];

/** Re-render every 30s so items move from "later today" to "due" on their own. */
export function useNowTick(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** The "Follow-ups" view on the Enquiries page: overdue, today and upcoming, with call / done / snooze / open. */
export function FollowUpsPanel({ onOpenEnquiry }: { onOpenEnquiry: (id: string) => void }) {
  const { items, isLoading } = useEnquiryFollowUps();
  const { active } = useHubStaff();
  const [mineOnly, setMineOnly] = useState(false);
  const now = useNowTick();

  const visible = useMemo(
    () => (mineOnly && active ? items.filter((item) => item.assignedStaffId === active.id) : items),
    [items, mineOnly, active],
  );
  const grouped = useMemo(() => {
    const out: Record<FollowUpBucket, EnquiryFollowUpItem[]> = { overdue: [], today: [], upcoming: [] };
    for (const item of visible) out[followUpBucket(item.followUpAt, now)].push(item);
    return out;
  }, [visible, now]);

  if (isLoading) {
    return (
      <Card className="rounded-xl">
        <CardContent className="space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4" data-testid="panel-follow-ups">
      {active ? (
        <div className="flex gap-2">
          <Button size="sm" variant={mineOnly ? "outline" : "default"} className="h-8 rounded-full" onClick={() => setMineOnly(false)}>
            Everyone ({items.length})
          </Button>
          <Button size="sm" variant={mineOnly ? "default" : "outline"} className="h-8 rounded-full" onClick={() => setMineOnly(true)}>
            My enquiries ({items.filter((i) => i.assignedStaffId === active.id).length})
          </Button>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <Card className="rounded-xl">
          <CardContent className="p-0">
            <EmptyState
              icon={CalendarClock}
              title="No follow-ups"
              description="Open an enquiry and choose Set follow-up when a customer asks you to call back later."
            />
          </CardContent>
        </Card>
      ) : (
        SECTIONS.map((section) => {
          const rows = grouped[section.key];
          if (section.key !== "today" && rows.length === 0) return null;
          return (
            <Card key={section.key} className="rounded-xl" data-testid={`section-follow-ups-${section.key}`}>
              <CardContent className="p-0">
                <div className="flex items-center justify-between border-b px-4 py-2.5">
                  <h3 className={cn("text-sm font-semibold", section.tone)}>
                    {section.title} <span className="font-normal text-muted-foreground">({rows.length})</span>
                  </h3>
                </div>
                {rows.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">{section.empty}</p>
                ) : (
                  <ul className="divide-y">
                    {rows.map((item) => (
                      <FollowUpRow key={item.id} item={item} now={now} onOpen={() => onOpenEnquiry(item.id)} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}

export function FollowUpRow({
  item,
  now,
  onOpen,
  compact,
}: {
  item: EnquiryFollowUpItem;
  now: Date;
  onOpen: () => void;
  compact?: boolean;
}) {
  const { toast } = useToast();
  const { markDone } = useFollowUpActions();
  const [dialogOpen, setDialogOpen] = useState(false);
  const due = isFollowUpDue(item.followUpAt, now);
  const tel = telHref(item.senderPhone);
  const route = [item.senderCity, item.shipmentType === "international" ? item.destinationCountry : item.receiverCity]
    .filter(Boolean)
    .join(" → ");

  return (
    <li className={cn("flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center lg:gap-4", compact && "px-3 py-2.5")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate font-medium">{item.senderName}</span>
          <span className="font-mono text-xs text-muted-foreground">{item.xgooOrderId || `#${item.requestNumber}`}</span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className={cn("inline-flex items-center gap-1 font-medium", due ? "text-red-600 dark:text-red-400" : "")}>
            {due ? <BellRing className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
            {formatFollowUpWhen(item.followUpAt, item.followUpAllDay, now)}
          </span>
          {tel ? (
            <a href={tel} className="inline-flex items-center gap-1 text-primary hover:underline">
              <Phone className="h-3.5 w-3.5" />
              {item.senderPhone}
            </a>
          ) : null}
          {route ? <span>{route}</span> : null}
          {item.assignedStaffName ? <span>· {item.assignedStaffName}</span> : null}
        </div>
        {item.followUpNote ? <p className="mt-1 text-sm text-foreground/80">“{item.followUpNote}”</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {tel ? (
          <Button asChild size="sm" className="h-8">
            <a href={tel} data-testid={`button-call-follow-up-${item.id}`}>
              <Phone className="mr-1.5 h-3.5 w-3.5" />
              Call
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
          data-testid={`button-done-follow-up-${item.id}`}
        >
          {markDone.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
          Done
        </Button>
        <SnoozeMenu
          enquiry={item}
          onPickDate={() => setDialogOpen(true)}
          className="h-8"
          label={due ? "Snooze" : "Reschedule"}
        />
        <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onOpen}>
          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
          Open
        </Button>
      </div>
      <FollowUpDialog open={dialogOpen} onOpenChange={setDialogOpen} enquiry={item} />
    </li>
  );
}
