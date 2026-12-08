import { useEffect, useMemo, useState } from "react";
import { EmptyState, LoadingState, MobileCard, MobileField, PageHeader, PageSection, PageShell, ResponsiveTable, Toolbar } from "@/components/layout/hub-page";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { format } from "date-fns";
import {
  ClipboardList,
  Clock,
  Eye,
  Loader2,
  MapPin,
  PackagePlus,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  BOOKING_FUNNEL_LABELS,
  bookingFunnel,
  bookingRequestToNewBookingHref,
  isCustomerBookingOrder,
} from "@/lib/booking-orders";
import type { EnquiryWithQuote } from "@/lib/enquiry-quote";
import type { CourierPartner } from "@shared/schema";
import { describeCustomerWhereabouts } from "@shared/link-booking";

const pickupJobLabels: Record<string, string> = {
  unassigned: "Needs partner",
  assigned: "Assigned",
  accepted: "Accepted",
  en_route: "En route",
  arrived: "Arrived",
  inspected: "Inspected",
  quote_sent: "Quote sent",
  quote_accepted: "Quote accepted",
  packed: "Packed",
  at_hub: "At XGoo store",
  awb_created: "AWB created",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

function formatInr(amount: string | number) {
  const value = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(value)) return `₹${amount}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function DetailLine({ label, value }: { label: string; value?: string | number | null }) {
  const text = value == null || String(value).trim() === "" ? "—" : String(value);
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 text-sm sm:grid-cols-[9.5rem_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line break-words font-medium">{text}</dd>
    </div>
  );
}

function partyAddress(request: EnquiryWithQuote, party: "sender" | "receiver") {
  const line2 = party === "sender" ? request.senderAddressLine2 : request.receiverAddressLine2;
  const city = party === "sender" ? request.senderCity : request.receiverCity;
  const state = party === "sender" ? request.senderState : request.receiverState;
  const pin = party === "sender" ? request.senderPincode : request.receiverPincode;
  const line1 = party === "sender" ? request.senderAddress : request.receiverAddress;
  return [line1, line2, [city, state].filter(Boolean).join(", "), pin].filter(Boolean).join("\n");
}

function querySearchTerm(searchString: string): string {
  const raw = searchString.startsWith("?") ? searchString.slice(1) : searchString;
  return new URLSearchParams(raw).get("q")?.trim() || "";
}

export default function BookingsPage() {
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState(() =>
    querySearchTerm(typeof window !== "undefined" ? window.location.search : ""),
  );
  const [funnelFilter, setFunnelFilter] = useState<"all" | "go" | "pro" | "in_store" | "website">("all");
  const [partnerByRequest, setPartnerByRequest] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<EnquiryWithQuote | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { data: requests, isLoading } = useQuery<EnquiryWithQuote[]>({
    queryKey: ["/api/booking-requests"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
  });
  const { data: partners } = useQuery<CourierPartner[]>({
    queryKey: ["/api/partners"],
  });

  useEffect(() => {
    const q = querySearchTerm(searchString);
    if (q) setSearch(q);
  }, [searchString]);

  const activePartners = (partners || []).filter((partner) => partner.isActive !== false);

  const bookings = useMemo(() => {
    return (requests || [])
      .filter((request) => isCustomerBookingOrder(request))
      .filter((request) => request.status !== "rejected")
      .filter((request) => {
        if (funnelFilter !== "all" && bookingFunnel(request) !== funnelFilter) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          request.requestNumber.toLowerCase().includes(q) ||
          request.senderName.toLowerCase().includes(q) ||
          request.receiverName.toLowerCase().includes(q) ||
          request.senderPhone.includes(q) ||
          (request.xgooOrderId || "").toLowerCase().includes(q)
        );
      });
  }, [requests, funnelFilter, search]);

  useEffect(() => {
    if (!selected) return;
    const next = (requests || []).find((request) => request.id === selected.id);
    if (next) setSelected(next);
  }, [requests, selected]);

  const openBooking = (request: EnquiryWithQuote) => {
    const partnerId = partnerByRequest[request.id] || "";
    if (request.convertedShipmentId) {
      navigate(`/shipments/${request.convertedShipmentId}`);
      return;
    }
    navigate(bookingRequestToNewBookingHref(request, partnerId || undefined));
  };

  const markReviewed = useMutation({
    mutationFn: async (id: string) => apiRequest("PATCH", `/api/booking-requests/${id}/status`, { status: "reviewed" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] }),
    onError: (error: Error) => toast({ title: "Could not update booking", description: error.message, variant: "destructive" }),
  });

  const bulkDelete = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await apiRequest("POST", "/api/booking-requests/bulk-delete", { ids });
      return (await res.json()) as { deleted: number; requested: number };
    },
    onSuccess: (result) => {
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
      if (selected && result.deleted > 0) {
        // Close detail if the open booking was removed.
        setSelected(null);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
      toast({
        title: "Bookings deleted",
        description: `Removed ${result.deleted} booking${result.deleted === 1 ? "" : "s"}.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not delete bookings",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const allVisibleSelected =
    bookings.length > 0 && bookings.every((request) => selectedIds.has(request.id));
  const someVisibleSelected = bookings.some((request) => selectedIds.has(request.id));

  const toggleSelectAll = (checked: boolean) => {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(bookings.map((request) => request.id)));
  };

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  useEffect(() => {
    // Drop selections that no longer appear in the filtered list.
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(bookings.map((request) => request.id));
      const next = new Set(Array.from(prev).filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [bookings]);

  const bookWithPartner = (request: (typeof bookings)[number]) => {
    if (!partnerByRequest[request.id] && activePartners.length > 0) {
      toast({
        title: "Select a courier partner",
        description: "Choose who will move this booking, then book in that partner.",
        variant: "destructive",
      });
      return;
    }
    if (request.status === "pending") {
      markReviewed.mutate(request.id);
    }
    openBooking(request);
  };

  const partnerSelect = (request: (typeof bookings)[number], triggerClassName: string, testId: string) => (
    <Select
      value={partnerByRequest[request.id] || ""}
      onValueChange={(value) => setPartnerByRequest((prev) => ({ ...prev, [request.id]: value }))}
    >
      <SelectTrigger className={triggerClassName} data-testid={testId}>
        <SelectValue placeholder="Select courier" />
      </SelectTrigger>
      <SelectContent>
        {activePartners.map((partner) => (
          <SelectItem key={partner.id} value={partner.id}>
            {partner.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <PageShell>
      <PageHeader
        title="Bookings"
        description="Customer orders from XGoo Go, XGoo Pro, and In Store. Pick a courier, then book in that partner."
        actions={
          <Button asChild data-testid="button-new-booking-from-list">
            <Link href="/bookings/new">
              <PackagePlus className="mr-2 h-4 w-4" />
              New walk-in booking
            </Link>
          </Button>
        }
      />

      <PageSection contentClassName="space-y-4">
          <Toolbar>
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search AWB request, sender, or phone"
                className="pl-9"
                data-testid="input-bookings-search"
              />
            </div>
            <Select value={funnelFilter} onValueChange={(value) => setFunnelFilter(value as typeof funnelFilter)}>
              <SelectTrigger className="w-full sm:w-44" data-testid="select-booking-funnel">
                <SelectValue placeholder="All funnels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All funnels</SelectItem>
                <SelectItem value="go">XGoo Go</SelectItem>
                <SelectItem value="pro">XGoo Pro</SelectItem>
                <SelectItem value="in_store">In Store</SelectItem>
                <SelectItem value="website">Store link</SelectItem>
              </SelectContent>
            </Select>
          </Toolbar>

          {selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-center gap-3 border border-primary/30 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium">{selectedIds.size} selected</span>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setConfirmBulkDelete(true)}
                disabled={bulkDelete.isPending}
                data-testid="button-bulk-delete-bookings"
              >
                {bulkDelete.isPending ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                )}
                Delete selected
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedIds(new Set())}
                data-testid="button-clear-booking-selection"
              >
                <X className="mr-1.5 h-3.5 w-3.5" />
                Clear
              </Button>
            </div>
          ) : null}

          {isLoading ? (
            <LoadingState rows={3} />
          ) : bookings.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No customer bookings"
              description="Orders from Go, Pro, and store QR appear here. Walk-in bookings start from New Booking."
            />
          ) : (
            <ResponsiveTable
              cards={bookings.map((request) => {
                const funnel = bookingFunnel(request);
                const booked = Boolean(request.convertedShipmentId);
                const isChecked = selectedIds.has(request.id);
                return (
                  <MobileCard
                    key={request.id}
                    testId={`card-booking-${request.id}`}
                    selected={isChecked}
                    onClick={() => setSelected(request)}
                    title={
                      <span className="flex items-center gap-2">
                        <span onClick={(event) => event.stopPropagation()} className="inline-flex">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(value) => toggleSelectOne(request.id, value === true)}
                            aria-label={`Select ${request.requestNumber}`}
                          />
                        </span>
                        <span className="truncate font-mono">{request.xgooOrderId || request.requestNumber}</span>
                      </span>
                    }
                    subtitle={request.createdAt ? format(new Date(request.createdAt), "dd MMM, HH:mm") : "—"}
                    badge={<Badge variant="secondary">{BOOKING_FUNNEL_LABELS[funnel]}</Badge>}
                    footer={
                      <>
                        {booked ? null : (
                          <div className="w-full">
                            {partnerSelect(request, "w-full", `select-card-booking-partner-${request.id}`)}
                          </div>
                        )}
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setSelected(request)}>
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          View
                        </Button>
                        {booked ? (
                          <Button asChild size="sm" variant="outline" className="flex-1">
                            <Link href={`/shipments/${request.convertedShipmentId}`}>Shipment</Link>
                          </Button>
                        ) : (
                          <Button size="sm" className="flex-1" onClick={() => bookWithPartner(request)}>
                            {markReviewed.isPending ? (
                              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Truck className="mr-1 h-3.5 w-3.5" />
                            )}
                            Book
                          </Button>
                        )}
                      </>
                    }
                  >
                    <MobileField label="From" >
                      {request.senderName}
                      <span className="block text-xs text-muted-foreground">{request.senderCity || "—"}</span>
                    </MobileField>
                    <MobileField label="To">
                      {request.receiverName}
                      <span className="block text-xs text-muted-foreground">{request.receiverCity || "—"}</span>
                    </MobileField>
                    <MobileField label="Package" full>
                      {request.weight ? `${request.weight} kg` : "—"} · {request.numberOfPieces || 1} pcs
                      {request.contentDescription ? (
                        <span className="block truncate text-xs text-muted-foreground">{request.contentDescription}</span>
                      ) : null}
                    </MobileField>
                    {booked ? (
                      <MobileField label="Courier" full>
                        <span className="text-muted-foreground">Already a shipment</span>
                      </MobileField>
                    ) : null}
                  </MobileCard>
                );
              })}
              table={
            <div className="overflow-x-auto border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={
                          allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                        }
                        onCheckedChange={(value) => toggleSelectAll(value === true)}
                        aria-label="Select all bookings"
                        data-testid="checkbox-select-all-bookings"
                      />
                    </TableHead>
                    <TableHead>Booking</TableHead>
                    <TableHead>Funnel</TableHead>
                    <TableHead>From → To</TableHead>
                    <TableHead>Package</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead className="w-[1%]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bookings.map((request) => {
                    const funnel = bookingFunnel(request);
                    const booked = Boolean(request.convertedShipmentId);
                    const isChecked = selectedIds.has(request.id);
                    return (
                      <TableRow
                        key={request.id}
                        className={cn("cursor-pointer", isChecked && "bg-muted/40")}
                        data-testid={`row-booking-${request.id}`}
                        onClick={() => setSelected(request)}
                      >
                        <TableCell onClick={(event) => event.stopPropagation()}>
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(value) => toggleSelectOne(request.id, value === true)}
                            aria-label={`Select ${request.requestNumber}`}
                            data-testid={`checkbox-booking-${request.id}`}
                          />
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{request.xgooOrderId || request.requestNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            {request.createdAt ? format(new Date(request.createdAt), "dd MMM, HH:mm") : "—"}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{BOOKING_FUNNEL_LABELS[funnel]}</Badge>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{request.senderName}</p>
                          <p className="text-xs text-muted-foreground">
                            {request.senderCity || "—"} → {request.receiverName} · {request.receiverCity || "—"}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm">
                          {request.weight ? `${request.weight} kg` : "—"} · {request.numberOfPieces || 1} pcs
                          {request.contentDescription ? (
                            <span className="block max-w-[180px] truncate text-xs text-muted-foreground">
                              {request.contentDescription}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell onClick={(event) => event.stopPropagation()}>
                          {booked ? (
                            <span className="text-sm text-muted-foreground">Already a shipment</span>
                          ) : (
                            partnerSelect(request, "w-[180px]", `select-booking-partner-${request.id}`)
                          )}
                        </TableCell>
                        <TableCell onClick={(event) => event.stopPropagation()}>
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSelected(request)}
                              data-testid={`button-view-booking-${request.id}`}
                            >
                              <Eye className="mr-1 h-3.5 w-3.5" />
                              View
                            </Button>
                            {booked ? (
                              <Button asChild size="sm" variant="outline">
                                <Link href={`/shipments/${request.convertedShipmentId}`}>Shipment</Link>
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => bookWithPartner(request)}
                                data-testid={`button-book-order-${request.id}`}
                              >
                                {markReviewed.isPending ? (
                                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Truck className="mr-1 h-3.5 w-3.5" />
                                )}
                                Book
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
              }
            />
          )}
      </PageSection>

      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedIds.size} booking{selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the selected booking requests from Hub. Linked pickup jobs are
              removed too. Converted shipments are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDelete.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={bulkDelete.isPending}
              onClick={(event) => {
                event.preventDefault();
                bulkDelete.mutate(Array.from(selectedIds));
              }}
              data-testid="button-confirm-bulk-delete-bookings"
            >
              {bulkDelete.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle>Booking details</DialogTitle>
                <DialogDescription>
                  {selected.xgooOrderId || selected.requestNumber} · {BOOKING_FUNNEL_LABELS[bookingFunnel(selected)]}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="capitalize">{selected.status}</Badge>
                  <Badge variant="outline">
                    {selected.shipmentType === "international"
                      ? `International${selected.destinationCountry ? ` · ${selected.destinationCountry}` : ""}`
                      : "Domestic"}
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    {selected.createdAt ? format(new Date(selected.createdAt), "PPP 'at' p") : "—"}
                  </span>
                </div>

                {(selected.pickupJob || selected.quotation) ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {selected.pickupJob ? (
                      <section className="space-y-2 border p-4">
                        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Pickup job</h3>
                        <dl className="space-y-2">
                          <DetailLine label="Partner" value={selected.pickupJob.partnerName} />
                          <DetailLine
                            label="Status"
                            value={pickupJobLabels[selected.pickupJob.status] || selected.pickupJob.status}
                          />
                        </dl>
                      </section>
                    ) : null}
                    {selected.quotation ? (
                      <section className="space-y-2 border p-4">
                        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Quotation</h3>
                        <dl className="space-y-2">
                          <DetailLine label="Quote no." value={selected.quotation.quotationNumber} />
                          <DetailLine label="Amount" value={formatInr(selected.quotation.totalAmount)} />
                          <DetailLine label="Customer" value={selected.quotation.status} />
                        </dl>
                      </section>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-6 sm:grid-cols-2">
                  <section className="space-y-3 border p-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Shipper</h3>
                    <dl className="space-y-2">
                      <DetailLine label="Name" value={selected.senderName} />
                      <DetailLine label="Phone" value={selected.senderPhone} />
                      <DetailLine label="Email" value={selected.senderEmail} />
                      <DetailLine label="Address" value={partyAddress(selected, "sender")} />
                    </dl>
                  </section>
                  <section className="space-y-3 border p-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Consignee</h3>
                    <dl className="space-y-2">
                      <DetailLine label="Name" value={selected.receiverName} />
                      <DetailLine label="Phone" value={selected.receiverPhone} />
                      <DetailLine label="Address" value={partyAddress(selected, "receiver")} />
                    </dl>
                  </section>
                </div>

                {selected.intake ? (
                  <section className="space-y-3 border p-4" data-testid="booking-intake">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Booking link</h3>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      <DetailLine
                        label="How"
                        value={
                          selected.intake.collectionMode === "store_drop"
                            ? "In-store drop-in"
                            : selected.intake.collectionMode === "doorstep_pickup"
                              ? "Doorstep pickup"
                              : null
                        }
                      />
                      <DetailLine
                        label="Customer was"
                        value={describeCustomerWhereabouts(selected.intake)}
                      />
                      {selected.intake.senderType === "business" ? (
                        <>
                          <DetailLine label="Business" value={selected.intake.companyName} />
                          <DetailLine label="GSTIN" value={selected.intake.gstNumber} />
                        </>
                      ) : null}
                      {selected.intake.customerLocationLabel ? (
                        <div className="sm:col-span-2">
                          <DetailLine label="Near" value={selected.intake.customerLocationLabel} />
                        </div>
                      ) : null}
                    </dl>
                    {selected.intake.customerLat !== null && selected.intake.customerLng !== null ? (
                      <a
                        href={`https://www.google.com/maps?q=${selected.intake.customerLat},${selected.intake.customerLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                        data-testid="link-customer-location"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Customer location on Google Maps
                        {selected.intake.customerAccuracyM ? ` (±${selected.intake.customerAccuracyM} m)` : ""}
                      </a>
                    ) : null}
                  </section>
                ) : null}

                <section className="space-y-3 border p-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Package</h3>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    <DetailLine label="Weight" value={selected.weight ? `${selected.weight} kg` : null} />
                    <DetailLine label="Pieces" value={selected.numberOfPieces || 1} />
                    <DetailLine
                      label="Dimensions"
                      value={
                        selected.packageLength || selected.packageWidth || selected.packageHeight
                          ? `${[selected.packageLength, selected.packageWidth, selected.packageHeight].filter(Boolean).join(" × ")} cm`
                          : null
                      }
                    />
                    <DetailLine label="Value" value={selected.declaredValue ? `₹${selected.declaredValue}` : null} />
                    <div className="sm:col-span-2">
                      <DetailLine label="Contents" value={selected.contentDescription} />
                    </div>
                    {selected.packageItems?.length ? (
                      <div className="sm:col-span-2">
                        <DetailLine label="Items" value={selected.packageItems.join(", ")} />
                      </div>
                    ) : null}
                  </dl>
                </section>

                <section className="space-y-3 border p-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Service</h3>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    <DetailLine label="Type" value={selected.serviceType || "surface"} />
                    <DetailLine label="Preference" value={selected.courierPreference} />
                    <DetailLine label="Pickup" value={selected.pickupLocationName} />
                    <DetailLine
                      label="Slot"
                      value={[selected.pickupDate, selected.pickupTimeSlot?.replace("-", " – ")].filter(Boolean).join(" · ")}
                    />
                  </dl>
                  {selected.pickupLat && selected.pickupLng ? (
                    <a
                      href={`https://www.google.com/maps?q=${selected.pickupLat},${selected.pickupLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Open pickup on map
                    </a>
                  ) : null}
                  {selected.notes ? (
                    <p className="flex items-start gap-2 text-sm">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {selected.notes}
                    </p>
                  ) : null}
                </section>

                {selected.packagePhotoUrls?.length ? (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Photos</h3>
                    <div className="flex flex-wrap gap-2">
                      {selected.packagePhotoUrls.map((url) => (
                        <a key={url} href={url} target="_blank" rel="noreferrer">
                          <img src={url} alt="Package" className="h-24 w-24 object-cover" />
                        </a>
                      ))}
                    </div>
                  </section>
                ) : null}

                <Separator />

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  {selected.convertedShipmentId ? (
                    <Button asChild>
                      <Link href={`/shipments/${selected.convertedShipmentId}`}>Open shipment</Link>
                    </Button>
                  ) : (
                    <>
                      <div className="w-full space-y-2 sm:max-w-xs">
                        <p className="text-sm font-medium">Courier partner</p>
                        <Select
                          value={partnerByRequest[selected.id] || ""}
                          onValueChange={(value) =>
                            setPartnerByRequest((prev) => ({ ...prev, [selected.id]: value }))
                          }
                        >
                          <SelectTrigger data-testid="select-detail-booking-partner">
                            <SelectValue placeholder="Select courier" />
                          </SelectTrigger>
                          <SelectContent>
                            {activePartners.map((partner) => (
                              <SelectItem key={partner.id} value={partner.id}>
                                {partner.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        onClick={() => {
                          if (!partnerByRequest[selected.id] && activePartners.length > 0) {
                            toast({
                              title: "Select a courier partner",
                              description: "Choose who will move this booking, then book in that partner.",
                              variant: "destructive",
                            });
                            return;
                          }
                          if (selected.status === "pending") markReviewed.mutate(selected.id);
                          openBooking(selected);
                        }}
                        data-testid="button-book-from-details"
                      >
                        <Truck className="mr-2 h-4 w-4" />
                        Book
                        {partnerByRequest[selected.id]
                          ? ` in ${activePartners.find((partner) => partner.id === partnerByRequest[selected.id])?.name || "partner"}`
                          : ""}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
