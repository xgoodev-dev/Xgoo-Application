import { addDays, format, startOfDay, startOfMonth, startOfWeek, startOfYear, subDays, subMonths } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type DatePreset =
  | "all"
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "last_7"
  | "this_month"
  | "last_month"
  | "last_30"
  | "this_year"
  | "custom";

export type DateFilterValue = { preset: DatePreset; from: string; to: string };

export const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  all: "All time",
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  last_week: "Last week",
  last_7: "Last 7 days",
  this_month: "This month",
  last_month: "Last month",
  last_30: "Last 30 days",
  this_year: "This year",
  custom: "Custom range",
};

export function todayInputValue() {
  return format(new Date(), "yyyy-MM-dd");
}

export function defaultDateFilter(preset: DatePreset = "all"): DateFilterValue {
  const today = todayInputValue();
  return { preset, from: today, to: today };
}

/** [start, end) in ms; null = open on that side. Weeks start on Monday. */
export function dateFilterBounds(value: DateFilterValue): { start: number | null; end: number | null } {
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1).getTime();
  switch (value.preset) {
    case "all":
      return { start: null, end: null };
    case "today":
      return { start: today.getTime(), end: tomorrow };
    case "yesterday":
      return { start: subDays(today, 1).getTime(), end: today.getTime() };
    case "this_week":
      return { start: startOfWeek(today, { weekStartsOn: 1 }).getTime(), end: tomorrow };
    case "last_week": {
      const thisWeek = startOfWeek(today, { weekStartsOn: 1 });
      return { start: subDays(thisWeek, 7).getTime(), end: thisWeek.getTime() };
    }
    case "last_month": {
      const thisMonth = startOfMonth(today);
      return { start: subMonths(thisMonth, 1).getTime(), end: thisMonth.getTime() };
    }
    case "last_7":
      return { start: subDays(today, 6).getTime(), end: tomorrow };
    case "this_month":
      return { start: startOfMonth(today).getTime(), end: tomorrow };
    case "last_30":
      return { start: subDays(today, 29).getTime(), end: tomorrow };
    case "this_year":
      return { start: startOfYear(today).getTime(), end: tomorrow };
    case "custom": {
      const from = value.from ? startOfDay(new Date(`${value.from}T00:00:00`)).getTime() : null;
      const to = value.to ? addDays(startOfDay(new Date(`${value.to}T00:00:00`)), 1).getTime() : null;
      return { start: from, end: to };
    }
  }
}

export function matchesDateFilter(value: DateFilterValue, date: string | Date | null | undefined) {
  const { start, end } = dateFilterBounds(value);
  if (start == null && end == null) return true;
  if (!date) return false;
  const ms = new Date(date).getTime();
  if (Number.isNaN(ms)) return false;
  return (start == null || ms >= start) && (end == null || ms < end);
}

const DEFAULT_PRESET_OPTIONS: readonly DatePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "last_7",
  "this_month",
  "last_30",
  "this_year",
];

/** Preset select plus From/To inputs when "Custom range" is picked. */
export function DateRangeFilter({
  value,
  onChange,
  className,
  triggerClassName,
  testId = "select-date-range",
  presets = DEFAULT_PRESET_OPTIONS,
  allowAll = true,
}: {
  value: DateFilterValue;
  onChange: (value: DateFilterValue) => void;
  className?: string;
  triggerClassName?: string;
  testId?: string;
  /** Presets to list above "All time" / "Custom range". */
  presets?: readonly DatePreset[];
  /** Show the "All time" option. */
  allowAll?: boolean;
}) {
  return (
    <div className={cn("contents", className)}>
      <Select value={value.preset} onValueChange={(preset) => onChange({ ...value, preset: preset as DatePreset })}>
        <SelectTrigger className={cn("w-full sm:w-[160px]", triggerClassName)} data-testid={testId}>
          <span className="flex min-w-0 items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            <SelectValue placeholder="Date" />
          </span>
        </SelectTrigger>
        <SelectContent>
          {presets.map((key) => (
            <SelectItem key={key} value={key}>
              {DATE_PRESET_LABELS[key]}
            </SelectItem>
          ))}
          {allowAll ? <SelectItem value="all">{DATE_PRESET_LABELS.all}</SelectItem> : null}
          <SelectSeparator />
          <SelectItem value="custom">{DATE_PRESET_LABELS.custom}…</SelectItem>
        </SelectContent>
      </Select>
      {value.preset === "custom" ? (
        <div className="col-span-full flex items-center gap-2 sm:col-span-1">
          <Input
            type="date"
            aria-label="From date"
            value={value.from}
            max={value.to || undefined}
            onChange={(event) => onChange({ ...value, from: event.target.value })}
            className="w-full sm:w-[150px]"
            data-testid="input-date-from"
          />
          <span className="shrink-0 text-sm text-muted-foreground">to</span>
          <Input
            type="date"
            aria-label="To date"
            value={value.to}
            min={value.from || undefined}
            onChange={(event) => onChange({ ...value, to: event.target.value })}
            className="w-full sm:w-[150px]"
            data-testid="input-date-to"
          />
        </div>
      ) : null}
    </div>
  );
}
