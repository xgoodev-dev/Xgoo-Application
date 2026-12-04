/**
 * Shared layout primitives for the staff-facing Hub / Command app.
 *
 * Every Hub page should render inside <PageShell> and start with <PageHeader>.
 * The goal is one consistent rhythm across pages:
 *   - Page:     full width by default; `narrow` for forms/settings
 *   - Header:   title 20px → 24px, muted description, actions wrap under the
 *               title on phones and sit to the right from `sm` up
 *   - Sections: card-like blocks with an optional title/description/actions row
 *   - Toolbars: filters that wrap; search grows to full width on phones
 *   - Tables:   <ResponsiveTable> shows a real table from `md` up and a stacked
 *               card list below it, so nothing forces horizontal page scroll
 *
 * All pieces use theme tokens (bg-card, text-muted-foreground, border) so they
 * follow light / dark automatically. Brand orange is `text-primary` / #FF4907.
 */
import * as React from "react";
import { Link } from "wouter";
import { AlertTriangle, ArrowLeft, Inbox, Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/* -------------------------------------------------------------------------- */
/* Page shell + header                                                         */
/* -------------------------------------------------------------------------- */

export function PageShell({
  className,
  width = "default",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  /** `default` / `full` use the full Hub canvas; `narrow` for forms/settings. */
  width?: "default" | "narrow" | "full";
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full min-w-0 flex-col gap-3 sm:gap-4",
        width === "default" && "max-w-none",
        width === "narrow" && "max-w-4xl",
        width === "full" && "max-w-none",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  backHref,
  backLabel = "Back",
  backTestId,
  icon: Icon,
  className,
  titleTestId,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  backTestId?: string;
  icon?: LucideIcon;
  className?: string;
  titleTestId?: string;
}) {
  return (
    <header
      className={cn(
        "flex min-w-0 flex-col gap-3 border-b border-zinc-200/80 pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:pb-5",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {backHref ? (
          <Link
            href={backHref}
            data-testid={backTestId}
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </Link>
        ) : null}
        {eyebrow ? (
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF4907]">{eyebrow}</p>
        ) : null}
        <h1
          className="flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight text-zinc-900 sm:text-2xl"
          data-testid={titleTestId}
        >
          {Icon ? (
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFF0E8] text-[#FF4907]">
              <Icon className="h-4 w-4" />
            </span>
          ) : null}
          <span className="min-w-0 break-words">{title}</span>
        </h1>
        {description ? (
          <div className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</div>
        ) : null}
      </div>
      {actions ? <PageActions>{actions}</PageActions> : null}
    </header>
  );
}

/** Button row used in page headers; full-width-friendly on phones. */
export function PageActions({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-2 [&>*]:max-w-full max-sm:[&>a]:flex-1 max-sm:[&>button]:flex-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Class for <TabsList> on Hub pages: scrolls sideways on phones instead of
 * overflowing the page, and sits inline from `sm` up.
 */
export const HUB_TABS_LIST =
  "h-auto w-full max-w-full justify-start overflow-x-auto whitespace-nowrap p-1 [scrollbar-width:none] sm:w-auto [&>button]:shrink-0";

/* -------------------------------------------------------------------------- */
/* Sections                                                                    */
/* -------------------------------------------------------------------------- */

export function PageSection({
  title,
  description,
  actions,
  className,
  contentClassName,
  bare = false,
  children,
  id,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** Render without the card surface (just the heading + children). */
  bare?: boolean;
  children?: React.ReactNode;
  id?: string;
}) {
  const hasHead = title || description || actions;
  return (
    <section
      id={id}
      className={cn(
        "min-w-0",
        !bare &&
          "rounded-2xl border border-zinc-200/80 bg-white text-card-foreground shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)]",
        className,
      )}
    >
      {hasHead ? (
        <div
          className={cn(
            "flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4",
            bare ? "mb-3" : "border-b border-zinc-100 px-4 py-3 sm:px-5",
          )}
        >
          <div className="min-w-0">
            {title ? <h2 className="text-base font-semibold leading-tight">{title}</h2> : null}
            {description ? (
              <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(!bare && "p-4 sm:p-5", contentClassName)}>{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Toolbar / filter bar                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Filter + search row. Children wrap; give the search input `className="sm:max-w-xs"`
 * and it fills the row on phones. Select triggers inside get full width on phones.
 */
export function Toolbar({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center",
        "max-sm:[&_button[role=combobox]]:w-full",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Pushes the following toolbar items to the right on sm+. */
export function ToolbarSpacer() {
  return <div className="hidden flex-1 sm:block" aria-hidden />;
}

/* -------------------------------------------------------------------------- */
/* Stats                                                                       */
/* -------------------------------------------------------------------------- */

export function StatGrid({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4", className)}>{children}</div>;
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  loading,
  className,
  onClick,
  active,
  testId,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
  loading?: boolean;
  className?: string;
  onClick?: () => void;
  active?: boolean;
  testId?: string;
}) {
  const toneClass = {
    default: "bg-muted text-muted-foreground",
    primary: "bg-primary/10 text-primary",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    danger: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  }[tone];
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-2xl border border-zinc-200/80 bg-white p-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)] sm:p-4",
        onClick && "transition-colors hover:border-primary/50",
        active && "border-primary ring-1 ring-primary",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-medium text-muted-foreground sm:text-sm">{label}</span>
        {Icon ? (
          <span
            className={cn(
              "hidden h-8 w-8 shrink-0 items-center justify-center rounded-full sm:inline-flex",
              toneClass,
            )}
          >
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="h-7 w-20" />
      ) : (
        <span className="truncate text-lg font-semibold tabular-nums tracking-tight sm:text-2xl">{value}</span>
      )}
      {hint ? <span className="truncate text-xs text-muted-foreground">{hint}</span> : null}
    </Comp>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty / loading / error states                                              */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-4 text-center",
        compact ? "gap-2 py-8" : "gap-3 py-12 sm:py-16",
        className,
      )}
    >
      <span className="inline-flex h-11 w-11 items-center justify-center bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description ? <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function LoadingState({
  label = "Loading…",
  rows,
  className,
}: {
  label?: string;
  /** Render skeleton rows instead of a spinner line. */
  rows?: number;
  className?: string;
}) {
  if (rows) {
    return (
      <div className={cn("space-y-2", className)} aria-busy="true" aria-label={label}>
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  return (
    <div className={cn("flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground", className)}>
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  onRetry,
  className,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title={title}
      description={description}
      className={className}
      action={
        onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : undefined
      }
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Responsive table → card list                                                */
/* -------------------------------------------------------------------------- */

/**
 * Renders `table` from `md` up and `cards` below it.
 * Wrap the existing <Table> in `table`, and pass a list of <MobileCard>s as `cards`.
 */
export function ResponsiveTable({
  table,
  cards,
  className,
}: {
  table: React.ReactNode;
  cards: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="hidden md:block">{table}</div>
      <div className="flex flex-col gap-2 md:hidden">{cards}</div>
    </div>
  );
}

export function MobileCard({
  title,
  subtitle,
  badge,
  children,
  footer,
  onClick,
  className,
  selected,
  testId,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  selected?: boolean;
  testId?: string;
}) {
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      data-testid={testId}
      className={cn(
        "min-w-0 rounded-2xl border border-zinc-200/80 bg-white p-3 text-card-foreground shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)]",
        onClick && "cursor-pointer transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected && "border-primary ring-1 ring-primary",
        className,
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{title}</div>
          {subtitle ? <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div> : null}
        </div>
        {badge ? <div className="shrink-0">{badge}</div> : null}
      </div>
      {children ? <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">{children}</dl> : null}
      {footer ? (
        <div
          className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3"
          onClick={(e) => e.stopPropagation()}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export function MobileField({
  label,
  children,
  full,
  className,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  full?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", full && "col-span-2", className)}>
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/** Bordered surface for tables on md+ so they look the same everywhere. */
export function TableSurface({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
