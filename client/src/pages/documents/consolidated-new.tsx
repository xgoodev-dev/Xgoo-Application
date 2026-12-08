import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  CalendarRange,
  Check,
  FileStack,
  Loader2,
  Package,
  Phone,
  Plus,
  Search,
  UserRound,
} from "lucide-react";
import type { Customer } from "@shared/schema";
import {
  EmptyState,
  LoadingState,
  ErrorState,
  PageHeader,
  PageSection,
  PageShell,
} from "@/components/layout/hub-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CustomerTypeBadge } from "@/components/shipments/ShipmentCustomer";
import {
  DateRangeFilter,
  dateFilterBounds,
  type DateFilterValue,
  type DatePreset,
} from "@/components/date-range-filter";
import { apiRequest, getAuthHeaders, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  formatInr,
  formatShortDate,
  type CandidateShipment,
  type CandidatesResponse,
} from "@/lib/consolidated-invoice";
import { InvoiceChargeControls, InvoiceSupplyTypeControls } from "@/components/documents/InvoiceChargeControls";
import {
  computeInvoiceCharges,
  defaultInvoiceCharges,
  fuelLabel,
  gstLabel,
  normalizeInvoiceCharges,
  supplyTypeNote,
  type InvoiceChargeSettings,
} from "@shared/invoice-charges";

/** Default GST % when switching GST to a percentage (office settings apply on the saved invoice). */
const DEFAULT_GST_RATE = 18;

const PERIOD_PRESETS: readonly DatePreset[] = ["this_week", "last_week", "this_month", "last_month"];

function periodToDates(value: DateFilterValue): { from: string; to: string } | null {
  if (value.preset === "custom") {
    if (!value.from || !value.to || value.to < value.from) return null;
    return { from: value.from, to: value.to };
  }
  const { start, end } = dateFilterBounds(value);
  if (start == null || end == null) return null;
  return { from: format(new Date(start), "yyyy-MM-dd"), to: format(new Date(end - 1), "yyyy-MM-dd") };
}

const digits = (v?: string | null) => (v || "").replace(/\D/g, "");

/* -------------------------------------------------------------------------- */
/* Customer picker                                                             */
/* -------------------------------------------------------------------------- */

function CustomerPicker({ onPick }: { onPick: (customer: Customer) => void }) {
  const [search, setSearch] = useState("");
  const { data: customers, isLoading, error, refetch } = useQuery<Customer[]>({ queryKey: ["/api/customers"] });
  const { data: counts } = useQuery<Record<string, number>>({ queryKey: ["/api/customers/shipment-counts"] });

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = digits(q);
    return (customers || [])
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (qDigits.length >= 3 && digits(c.phone).includes(qDigits)) ||
          (c.gstNumber || "").toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const biz = Number(b.customerType === "business") - Number(a.customerType === "business");
        if (biz) return biz;
        const byCount = (counts?.[b.id] || 0) - (counts?.[a.id] || 0);
        if (byCount) return byCount;
        return a.name.localeCompare(b.name);
      })
      .slice(0, q ? 30 : 12);
  }, [customers, counts, search]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search business or customer by name, phone or GSTIN…"
          className="pl-9"
          data-testid="input-consolidated-customer-search"
        />
      </div>
      {isLoading ? (
        <LoadingState rows={3} />
      ) : error ? (
        <ErrorState description="Could not load customers." onRetry={() => refetch()} />
      ) : results.length === 0 ? (
        <EmptyState
          compact
          icon={UserRound}
          title={search ? "No customer matches" : "No customers yet"}
          description="Add the business on the Customers page (or on a shipment's Customer card), then come back."
        />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {results.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c)}
              className="flex min-w-0 items-start gap-3 rounded-xl border border-zinc-200/80 bg-white p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid={`button-pick-customer-${c.id}`}
            >
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                {c.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-semibold">{c.name}</span>
                  <CustomerTypeBadge type={c.customerType} />
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {c.phone}
                  {c.city ? ` · ${c.city}` : ""}
                  {counts?.[c.id] ? ` · ${counts[c.id]} shipment${counts[c.id] === 1 ? "" : "s"}` : ""}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shipment rows                                                               */
/* -------------------------------------------------------------------------- */

function ShipmentBadges({ shipment }: { shipment: CandidateShipment }) {
  return (
    <>
      {shipment.billedOn ? (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800">
          On {shipment.billedOn.invoiceNumber}
        </Badge>
      ) : null}
      {shipment.matchedBy === "sender_phone" ? (
        <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[10px] text-muted-foreground">
          <Phone className="h-3 w-3" /> Sender phone
        </Badge>
      ) : null}
      {shipment.matchedBy === "manual" ? (
        <Badge variant="outline" className="border-primary/40 bg-primary/5 px-1.5 py-0 text-[10px] text-primary">
          Added
        </Badge>
      ) : null}
      {shipment.totalAmount <= 0 ? (
        <Badge variant="outline" className="border-red-200 bg-red-50 px-1.5 py-0 text-[10px] text-red-700">
          No amount
        </Badge>
      ) : null}
    </>
  );
}

function AddShipment({
  onAdd,
  existingIds,
}: {
  onAdd: (shipment: CandidateShipment) => void;
  existingIds: Set<string>;
}) {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CandidateShipment[] | null>(null);
  const [busy, setBusy] = useState(false);

  const find = async () => {
    if (q.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/consolidated-invoices/lookup-shipment?q=${encodeURIComponent(q.trim())}`, {
        headers: await getAuthHeaders(),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Search failed");
      setResults((await res.json()) as CandidateShipment[]);
    } catch (error) {
      toast({ title: "Could not search shipments", description: String((error as Error).message), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Add a shipment by booking ID or AWB"
            className="pl-9"
            data-testid="input-consolidated-add-shipment"
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy || q.trim().length < 3}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 sm:mr-1.5" />}
          <span className="hidden sm:inline">Find</span>
        </Button>
      </form>
      {results ? (
        results.length === 0 ? (
          <p className="text-xs text-muted-foreground">No shipment found for “{q}”.</p>
        ) : (
          <div className="divide-y rounded-xl border border-zinc-200/80">
            {results.map((s) => {
              const already = existingIds.has(s.id);
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold">{s.bookingNumber}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatShortDate(s.shippedAt)} · {s.origin} → {s.destination} · {formatInr(s.totalAmount)}
                    </p>
                  </div>
                  {s.billedOn ? (
                    <Badge variant="outline" className="shrink-0 border-amber-300 bg-amber-50 text-[10px] text-amber-800">
                      On {s.billedOn.invoiceNumber}
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant={already ? "ghost" : "outline"}
                      disabled={already}
                      onClick={() => {
                        onAdd(s);
                        setResults(null);
                        setQ("");
                      }}
                    >
                      {already ? <Check className="h-4 w-4" /> : "Add"}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export default function NewConsolidatedInvoicePage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [period, setPeriod] = useState<DateFilterValue>(() => {
    const today = format(new Date(), "yyyy-MM-dd");
    return { preset: "last_week", from: today, to: today };
  });
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<CandidateShipment[]>([]);
  const [notes, setNotes] = useState("");
  const [rawCharges, setCharges] = useState<InvoiceChargeSettings>(() => defaultInvoiceCharges(DEFAULT_GST_RATE));
  const charges = normalizeInvoiceCharges(rawCharges);
  const sezNote = supplyTypeNote(charges);

  // Preselect a customer when opened from the Customers page (?customerId=…).
  const preselectId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("customerId") : null;
  const { data: allCustomers } = useQuery<Customer[]>({ queryKey: ["/api/customers"], enabled: Boolean(preselectId) });
  useEffect(() => {
    if (preselectId && !customer && allCustomers) {
      const found = allCustomers.find((c) => c.id === preselectId);
      if (found) setCustomer(found);
    }
  }, [preselectId, allCustomers, customer]);

  const dates = periodToDates(period);
  const candidatesUrl =
    customer && dates
      ? `/api/consolidated-invoices/candidates?customerId=${encodeURIComponent(customer.id)}&from=${dates.from}&to=${dates.to}`
      : null;
  const candidates = useQuery<CandidatesResponse>({
    queryKey: [candidatesUrl],
    enabled: Boolean(candidatesUrl),
    staleTime: 0,
  });

  // New customer or period → start again with everything ticked.
  useEffect(() => {
    setUnticked(new Set());
    setAdded([]);
  }, [candidatesUrl]);

  const rows = useMemo(() => {
    const base = candidates.data?.shipments || [];
    const ids = new Set(base.map((s) => s.id));
    return [...base, ...added.filter((s) => !ids.has(s.id))];
  }, [candidates.data, added]);
  const rowIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const selectable = rows.filter((r) => !r.billedOn);
  const selected = selectable.filter((r) => !unticked.has(r.id));
  const billedCount = rows.length - selectable.length;
  const phoneMatched = selectable.filter((r) => r.matchedBy === "sender_phone");
  const chargeTotals = computeInvoiceCharges(
    selected.map((r) => ({ subtotal: r.subtotal, gstAmount: r.gstAmount })),
    charges,
  );
  const totals = { subtotal: chargeTotals.subtotal, fuel: chargeTotals.fuelAmount, gst: chargeTotals.gstAmount, total: chargeTotals.totalAmount };

  const toggle = (id: string, on: boolean) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });
  const setAll = (on: boolean) => setUnticked(on ? new Set() : new Set(selectable.map((r) => r.id)));
  const allTicked = selectable.length > 0 && selected.length === selectable.length;

  const create = useMutation({
    mutationFn: async () => {
      if (!customer || !dates) throw new Error("Pick a customer and period first");
      const res = await apiRequest("POST", "/api/consolidated-invoices", {
        customerId: customer.id,
        from: dates.from,
        to: dates.to,
        shipmentIds: selected.map((s) => s.id),
        notes: notes.trim() || null,
        charges,
      });
      return (await res.json()) as { id: string; invoiceNumber: string };
    },
    onSuccess: (invoice) => {
      queryClient.invalidateQueries({ queryKey: ["/api/consolidated-invoices"] });
      toast({ title: `Invoice ${invoice.invoiceNumber} created`, description: `${selected.length} shipments billed.` });
      setLocation(`/invoices/consolidated/${invoice.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Could not create the invoice", description: error.message, variant: "destructive" });
      if (candidatesUrl) queryClient.invalidateQueries({ queryKey: [candidatesUrl] });
    },
  });

  const canGenerate = Boolean(customer && dates && selected.length > 0) && !create.isPending;

  const summary = (
    <div className="space-y-3">
      <InvoiceSupplyTypeControls charges={charges} onChange={setCharges} />
      {sezNote ? (
        <p className="rounded border border-orange-200 bg-orange-50 px-2 py-1.5 text-[11px] font-semibold uppercase leading-snug text-orange-900">
          {sezNote}
        </p>
      ) : null}
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Shipments</dt>
          <dd className="font-medium tabular-nums">
            {selected.length}
            {selectable.length !== selected.length ? <span className="text-muted-foreground"> of {selectable.length}</span> : null}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{formatInr(totals.subtotal)}</dd>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{fuelLabel(charges)}</dt>
            <dd className="tabular-nums">{formatInr(totals.fuel)}</dd>
          </div>
          <InvoiceChargeControls kind="fuel" charges={charges} onChange={setCharges} />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{gstLabel(charges)}</dt>
            <dd className="tabular-nums">{formatInr(totals.gst)}</dd>
          </div>
          <InvoiceChargeControls
            kind="gst"
            charges={charges}
            onChange={setCharges}
            currentGstAmount={totals.gst}
            defaultGstRate={DEFAULT_GST_RATE}
          />
        </div>
        <div className="flex justify-between gap-3 border-t border-zinc-100 pt-2 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums text-primary" data-testid="text-consolidated-total">
            {formatInr(totals.total)}
          </dd>
        </div>
      </dl>
      <Textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes on the invoice (optional) — e.g. bank details or payment terms"
        rows={3}
        data-testid="input-consolidated-notes"
      />
      <Button
        className="w-full"
        disabled={!canGenerate}
        onClick={() => create.mutate()}
        data-testid="button-generate-consolidated-invoice"
      >
        {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileStack className="mr-2 h-4 w-4" />}
        Generate invoice
      </Button>
    </div>
  );

  return (
    <PageShell className="pb-28 lg:pb-0">
      <PageHeader
        icon={FileStack}
        backHref="/invoices"
        backLabel="Invoices"
        title="New consolidated invoice"
        description="Bill a business or regular customer for all their shipments in a week, month or any period."
      />

      <div className="grid min-w-0 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-3 sm:space-y-4">
          {/* 1. Customer */}
          <PageSection
            title="1. Business or customer"
            actions={
              customer ? (
                <Button variant="ghost" size="sm" onClick={() => setCustomer(null)} data-testid="button-change-customer">
                  Change
                </Button>
              ) : undefined
            }
          >
            {customer ? (
              <div className="flex min-w-0 items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                  {customer.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate font-semibold">{customer.name}</p>
                    <CustomerTypeBadge type={customer.customerType} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {[customer.phone, customer.email, customer.gstNumber ? `GSTIN ${customer.gstNumber}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
            ) : (
              <CustomerPicker onPick={setCustomer} />
            )}
          </PageSection>

          {/* 2. Period */}
          <PageSection title="2. Billing period">
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <DateRangeFilter
                value={period}
                onChange={setPeriod}
                presets={PERIOD_PRESETS}
                allowAll={false}
                triggerClassName="sm:w-[180px]"
                testId="select-consolidated-period"
              />
              {dates ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarRange className="h-4 w-4" />
                  {formatShortDate(`${dates.from}T00:00:00`)} – {formatShortDate(`${dates.to}T00:00:00`)}
                </span>
              ) : (
                <span className="text-sm text-destructive">Pick a valid start and end date.</span>
              )}
            </div>
          </PageSection>

          {/* 3. Shipments */}
          <PageSection
            title="3. Shipments"
            description={
              customer && candidates.data
                ? `${rows.length} shipment${rows.length === 1 ? "" : "s"} in this period${billedCount ? ` · ${billedCount} already billed` : ""}`
                : "Pick a customer and period to see their shipments."
            }
            actions={
              selectable.length > 0 ? (
                <Button variant="outline" size="sm" onClick={() => setAll(!allTicked)} data-testid="button-toggle-all-shipments">
                  {allTicked ? "Untick all" : "Tick all"}
                </Button>
              ) : undefined
            }
            contentClassName="p-0 sm:p-0"
          >
            {!customer || !dates ? (
              <EmptyState compact icon={Package} title="No shipments yet" description="Choose who to bill and the period above." />
            ) : candidates.isLoading ? (
              <LoadingState rows={4} className="p-4" />
            ) : candidates.error ? (
              <ErrorState description={(candidates.error as Error).message} onRetry={() => candidates.refetch()} />
            ) : (
              <div className="space-y-3">
                {phoneMatched.length > 0 ? (
                  <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:mx-5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      {phoneMatched.length} shipment{phoneMatched.length === 1 ? " was" : "s were"} matched by the sender's
                      phone number, not a saved link. Check them before billing. Generating the invoice links them to{" "}
                      {customer.name}.
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-amber-900 hover:bg-amber-100"
                      onClick={() =>
                        setUnticked((prev) => new Set([...Array.from(prev), ...phoneMatched.map((r) => r.id)]))
                      }
                    >
                      Untick these
                    </Button>
                  </div>
                ) : null}
                {candidates.data && !candidates.data.phoneMatching ? (
                  <p className="mx-4 mt-4 text-xs text-muted-foreground sm:mx-5">
                    This customer shares the store's phone number, so only shipments linked to them are listed.
                  </p>
                ) : null}

                {rows.length === 0 ? (
                  <EmptyState
                    compact
                    icon={Package}
                    title="No shipments in this period"
                    description="Try another period, or add a shipment by booking ID below."
                  />
                ) : (
                  <>
                    {/* Desktop / tablet table */}
                    <div className="hidden overflow-x-auto md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-10 pl-5">
                              <Checkbox
                                checked={allTicked ? true : selected.length > 0 ? "indeterminate" : false}
                                onCheckedChange={(v) => setAll(v === true)}
                                aria-label="Tick all shipments"
                              />
                            </TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead>Booking / AWB</TableHead>
                            <TableHead>Route</TableHead>
                            <TableHead className="text-right">Weight</TableHead>
                            <TableHead className="pr-5 text-right">Amount</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((s) => {
                            const disabled = Boolean(s.billedOn);
                            const checked = !disabled && !unticked.has(s.id);
                            return (
                              <TableRow
                                key={s.id}
                                className={cn(!checked && "text-muted-foreground", disabled && "bg-muted/40")}
                                data-testid={`row-consolidated-shipment-${s.id}`}
                              >
                                <TableCell className="pl-5">
                                  <Checkbox
                                    checked={checked}
                                    disabled={disabled}
                                    onCheckedChange={(v) => toggle(s.id, v === true)}
                                    aria-label={`Include ${s.bookingNumber}`}
                                  />
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-sm">{formatShortDate(s.shippedAt)}</TableCell>
                                <TableCell>
                                  <div className="font-mono text-sm font-medium">{s.bookingNumber}</div>
                                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                    {s.awbNumber ? <span className="text-xs text-muted-foreground">AWB {s.awbNumber}</span> : null}
                                    <ShipmentBadges shipment={s} />
                                  </div>
                                </TableCell>
                                <TableCell className="max-w-[260px] text-sm">
                                  <div className="truncate">
                                    {s.origin} → {s.destination}
                                  </div>
                                  <div className="truncate text-xs text-muted-foreground">{s.receiverName}</div>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                                  {s.weight ? `${s.weight.toFixed(2)} kg` : "—"}
                                </TableCell>
                                <TableCell className="whitespace-nowrap pr-5 text-right text-sm font-medium tabular-nums">
                                  {formatInr(s.totalAmount)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Phone cards */}
                    <div className="space-y-2 px-3 md:hidden">
                      {rows.map((s) => {
                        const disabled = Boolean(s.billedOn);
                        const checked = !disabled && !unticked.has(s.id);
                        return (
                          <label
                            key={s.id}
                            className={cn(
                              "flex min-w-0 items-start gap-3 rounded-xl border border-zinc-200/80 bg-white p-3",
                              checked && "border-primary/40 bg-primary/[0.03]",
                              disabled && "bg-muted/40",
                            )}
                            data-testid={`card-consolidated-shipment-${s.id}`}
                          >
                            <Checkbox
                              className="mt-0.5"
                              checked={checked}
                              disabled={disabled}
                              onCheckedChange={(v) => toggle(s.id, v === true)}
                              aria-label={`Include ${s.bookingNumber}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="truncate font-mono text-sm font-semibold">{s.bookingNumber}</p>
                                <p className={cn("shrink-0 text-sm font-semibold tabular-nums", !checked && "text-muted-foreground")}>
                                  {formatInr(s.totalAmount)}
                                </p>
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                {formatShortDate(s.shippedAt)}
                                {s.weight ? ` · ${s.weight.toFixed(2)} kg` : ""}
                                {s.awbNumber ? ` · AWB ${s.awbNumber}` : ""}
                              </p>
                              <p className="truncate text-sm">
                                {s.origin} → {s.destination}
                              </p>
                              <div className="flex flex-wrap gap-1 pt-1">
                                <ShipmentBadges shipment={s} />
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="border-t border-zinc-100 p-4 sm:px-5">
                  <AddShipment
                    existingIds={rowIds}
                    onAdd={(s) => {
                      setAdded((prev) => [...prev, s]);
                      toggle(s.id, true);
                    }}
                  />
                </div>
              </div>
            )}
          </PageSection>
        </div>

        {/* Summary: side column on desktop */}
        <aside className="hidden lg:block">
          <PageSection title="Invoice total" className="sticky top-4">
            {customer ? (
              <p className="mb-3 truncate text-sm">
                <span className="text-muted-foreground">Bill to </span>
                <span className="font-medium">{customer.name}</span>
              </p>
            ) : null}
            {summary}
          </PageSection>
        </aside>
      </div>

      {/* Summary: below the shipments on phone / tablet (plus a sticky total bar on phones) */}
      <div className="lg:hidden">
        <PageSection title="Invoice total">{summary}</PageSection>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 p-3 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur md:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {selected.length} shipment{selected.length === 1 ? "" : "s"} · GST {formatInr(totals.gst, 0)}
            </p>
            <p className="text-lg font-semibold tabular-nums text-primary">{formatInr(totals.total)}</p>
          </div>
          <Button disabled={!canGenerate} onClick={() => create.mutate()} data-testid="button-generate-consolidated-invoice-mobile">
            {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileStack className="mr-2 h-4 w-4" />}
            Generate
          </Button>
        </div>
      </div>
    </PageShell>
  );
}
