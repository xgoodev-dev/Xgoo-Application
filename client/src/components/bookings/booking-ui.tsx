import type { ReactNode } from "react";
import { ArrowRight, Calculator, ClipboardList, ExternalLink, Globe, Info, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shared look for the New Booking page and each courier's booking form:
 * section cards with an icon tile, a partner mark, the info banner, and the Order Summary rail.
 */

export const bookingSectionClass = "overflow-hidden rounded-xl border border-border/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
export const bookingTriggerClass = "px-4 py-3.5 hover:no-underline sm:px-5 [&[data-state=open]]:border-b [&[data-state=open]]:border-border/60";
export const bookingContentClass = "px-4 pb-5 pt-4 sm:px-5";

export function BookingSectionTitle({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-3 text-left">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-primary dark:bg-orange-500/15">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-base font-semibold text-foreground">{title}</span>
        {subtitle ? (
          <span className="block truncate text-xs font-normal text-muted-foreground sm:text-sm">{subtitle}</span>
        ) : null}
      </span>
    </span>
  );
}

/** Plain (non-collapsible) section card with the same header style. */
export function BookingSection({
  icon,
  title,
  subtitle,
  actions,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(bookingSectionClass, className)}>
      <header className="flex flex-col gap-3 border-b border-border/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <BookingSectionTitle icon={icon} title={title} subtitle={subtitle} />
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className={bookingContentClass}>{children}</div>
    </section>
  );
}

/** Small brand-coloured mark for each courier tab (text marks, not the couriers' logos). */
export function PartnerMark({ courierKey, className }: { courierKey: string; className?: string }) {
  const base = cn("inline-flex shrink-0 items-center justify-center font-black leading-none", className);
  switch (courierKey) {
    case "world-first":
      return <Globe className={cn("h-4 w-4 text-blue-600", className)} />;
    case "delhivery":
      return <span className={cn(base, "text-[15px] text-foreground")}>D</span>;
    case "st":
      return <span className={cn(base, "text-[15px] italic text-red-600")}>ST</span>;
    case "franch":
      return <span className={cn(base, "text-[15px] italic text-fuchsia-600")}>F</span>;
    case "tirupati":
      return <span className={cn(base, "text-[15px] text-orange-500")}>T</span>;
    case "atlantic":
      return <span className={cn(base, "text-[15px] text-orange-600")}>A</span>;
    case "bluedart":
      return <span className={cn(base, "text-[15px] italic text-emerald-600")}>BD</span>;
    case "dtdc":
      return <span className={cn(base, "text-[12px] italic text-blue-700")}>DTDC</span>;
    case "fedex":
      return (
        <span className={cn(base, "text-[12px]")}>
          <span className="text-purple-700 dark:text-purple-400">Fed</span>
          <span className="text-orange-500">Ex</span>
        </span>
      );
    default:
      return <span className={cn(base, "text-[13px] text-muted-foreground")}>{courierKey.slice(0, 1).toUpperCase()}</span>;
  }
}

export function BookingInfoBanner({
  children,
  linkLabel,
  linkHref,
}: {
  children: ReactNode;
  linkLabel?: string;
  linkHref?: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-sm text-foreground/85 dark:border-blue-500/20 dark:bg-blue-500/10 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>{children}</span>
      </p>
      {linkLabel && linkHref ? (
        <a
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 pl-6 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300 sm:pl-0"
        >
          {linkLabel}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : null}
    </div>
  );
}

export function VolumetricFormulaNote() {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-blue-50/70 px-3 py-2.5 text-xs text-foreground/80 dark:bg-blue-500/10">
      <Info className="mt-px h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
      <span>
        <span className="font-semibold">Volumetric Weight Formula:</span> (L × W × H) / 5000 (in kg). The higher value
        between actual weight and volumetric weight will be considered for final billing.
      </span>
    </p>
  );
}

/** Volumetric kg for a set of box rows (cm), counting pieces. */
export function volumetricKg(
  rows: Array<{ length?: string; width?: string; height?: string; numberOfPieces?: string }>,
) {
  return rows.reduce((sum, row) => {
    const l = parseFloat(row.length || "0") || 0;
    const w = parseFloat(row.width || "0") || 0;
    const h = parseFloat(row.height || "0") || 0;
    const pcs = Math.max(1, parseInt(row.numberOfPieces || "1", 10) || 1);
    return sum + ((l * w * h) / 5000) * pcs;
  }, 0);
}

export function formatKg(value: number) {
  return `${value.toFixed(3)} kg`;
}

export type SummaryRow = { label: string; value: ReactNode; strong?: boolean };

export function OrderSummaryCard({
  partnerKey,
  partnerName,
  rows,
  amount,
  amountLoading,
  children,
  onRateCalculator,
  rateTestId,
  submit,
  className,
}: {
  partnerKey?: string;
  partnerName?: string;
  rows: SummaryRow[];
  amount: ReactNode;
  amountLoading?: boolean;
  children?: ReactNode;
  onRateCalculator?: () => void;
  rateTestId?: string;
  submit?: ReactNode;
  className?: string;
}) {
  return (
    <aside className={cn("h-fit space-y-0 lg:sticky lg:top-4", className)}>
      <div className={cn(bookingSectionClass, "overflow-hidden")}>
        <div className="flex items-center gap-2.5 border-b border-orange-100 bg-orange-50/70 px-4 py-3.5 dark:border-orange-500/20 dark:bg-orange-500/10">
          <ClipboardList className="h-5 w-5 text-primary" />
          <h3 className="text-base font-bold text-foreground">Order Summary</h3>
        </div>
        <div className="space-y-4 p-4">
          <dl className="space-y-2.5 text-sm">
            {partnerName ? (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Courier Partner</dt>
                <dd className="flex min-w-0 items-center gap-2 font-semibold">
                  {partnerKey ? <PartnerMark courierKey={partnerKey} /> : null}
                  <span className="truncate">{partnerName}</span>
                </dd>
              </div>
            ) : null}
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd
                  className={cn(
                    "min-w-0 truncate text-right tabular-nums",
                    row.strong ? "text-base font-bold text-foreground" : "font-medium",
                  )}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          {children}
          <div className="rounded-lg bg-orange-50/80 px-4 py-3 dark:bg-orange-500/10">
            <p className="text-sm text-muted-foreground">Estimated Amount</p>
            <p className="mt-0.5 flex items-center gap-2 text-2xl font-bold tabular-nums text-primary">
              {amountLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
              {amount}
            </p>
          </div>
          {onRateCalculator ? (
            <Button type="button" variant="outline" className="h-11 w-full" onClick={onRateCalculator} data-testid={rateTestId}>
              <Calculator className="mr-2 h-4 w-4" />
              Rate Calculator
            </Button>
          ) : null}
          {submit}
        </div>
      </div>
    </aside>
  );
}

export function SummarySubmitButton({
  disabled,
  submitting,
  label,
  pendingLabel,
  testId = "button-create-booking",
}: {
  disabled?: boolean;
  submitting?: boolean;
  label: string;
  pendingLabel: string;
  testId?: string;
}) {
  return (
    <Button type="submit" disabled={disabled || submitting} className="h-12 w-full text-base font-semibold" data-testid={testId}>
      {submitting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          {pendingLabel}
        </>
      ) : (
        <>
          {label}
          <ArrowRight className="ml-2 h-4 w-4" />
        </>
      )}
    </Button>
  );
}
