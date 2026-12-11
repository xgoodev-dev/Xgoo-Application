import { format } from "date-fns";
import { cn } from "@/lib/utils";

export type AttendanceDay = {
  date: string;
  status: "present" | "working" | "leave" | "half_day_leave" | "absent" | "week_off" | "upcoming";
  checkIn: string | null;
  checkOut: string | null;
  source: "button" | "app" | null;
  activeMinutes: number;
  leaveType?: string | null;
};

export const ATTENDANCE_STYLES: Record<AttendanceDay["status"], { label: string; cell: string; dot: string }> = {
  present: { label: "Present", cell: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300", dot: "bg-emerald-500" },
  working: { label: "Working now", cell: "bg-emerald-500/25 text-emerald-900 ring-1 ring-emerald-500 dark:text-emerald-200", dot: "bg-emerald-600" },
  leave: { label: "On leave", cell: "bg-sky-500/15 text-sky-800 dark:text-sky-300", dot: "bg-sky-500" },
  half_day_leave: { label: "Half-day leave", cell: "bg-sky-500/10 text-sky-800 dark:text-sky-300", dot: "bg-sky-400" },
  absent: { label: "Absent", cell: "bg-rose-500/10 text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
  week_off: { label: "Week off", cell: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/40" },
  upcoming: { label: "—", cell: "text-muted-foreground", dot: "bg-transparent border" },
};

const t = (v: string | null) => (v ? format(new Date(v), "h:mm a") : "");

export function dayTitle(d: AttendanceDay) {
  const label = ATTENDANCE_STYLES[d.status].label;
  const times = d.checkIn ? ` · ${t(d.checkIn)}${d.checkOut ? ` – ${t(d.checkOut)}` : ""}` : "";
  return `${format(new Date(`${d.date}T00:00:00`), "EEE d MMM")}: ${label}${times}`;
}

/** Month grid, Monday first. */
export function AttendanceCalendar({ days }: { days: AttendanceDay[] }) {
  if (!days.length) return null;
  const first = new Date(`${days[0].date}T00:00:00`);
  const lead = (first.getDay() + 6) % 7;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }).map((_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {days.map((d) => (
          <div
            key={d.date}
            title={dayTitle(d)}
            className={cn("flex aspect-square flex-col items-center justify-center rounded-lg text-xs sm:aspect-auto sm:h-14", ATTENDANCE_STYLES[d.status].cell)}
          >
            <span className="font-semibold tabular-nums">{Number(d.date.slice(8))}</span>
            {d.checkIn ? <span className="hidden text-[10px] opacity-80 sm:block">{t(d.checkIn)}</span> : null}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {(["present", "leave", "half_day_leave", "absent", "week_off"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-full", ATTENDANCE_STYLES[s].dot)} />
            {ATTENDANCE_STYLES[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}
