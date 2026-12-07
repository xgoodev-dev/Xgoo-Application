import { EmptyState } from "@/components/layout/hub-page";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { format } from "date-fns";
import { Package, Plus, Search, Receipt, Printer, Download, FileText, FileStack, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { ShipmentWithRelations } from "@shared/schema";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { scopeHubRecords } from "@/lib/hub-store-scope";
import { Badge } from "@/components/ui/badge";
import {
  formatInr,
  periodLabel,
  type ConsolidatedInvoiceSummary,
} from "@/lib/consolidated-invoice";
import type { InvoiceBillTo } from "@shared/schema";

function formatCurrency(amount: string | number) {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function ConsolidatedInvoicesCard() {
  const { data, isLoading } = useQuery<ConsolidatedInvoiceSummary[]>({
    queryKey: ["/api/consolidated-invoices"],
    staleTime: 0,
  });
  const invoices = data || [];

  return (
    <Card className="rounded-xl">
      <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <FileStack className="h-4 w-4 text-primary" />
            Consolidated invoices
          </h2>
          <p className="text-sm text-muted-foreground">
            One invoice for a business or regular customer's shipments over a week, month or any period.
          </p>
        </div>
        <Button asChild className="w-full sm:w-auto" data-testid="button-new-consolidated-invoice">
          <Link href="/invoices/consolidated/new">
            <Plus className="mr-2 h-4 w-4" />
            New consolidated invoice
          </Link>
        </Button>
      </div>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : invoices.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground sm:px-5">
            No consolidated invoices yet. Pick a business, a period and its shipments to bill them together.
          </p>
        ) : (
          <div className="max-h-[420px] divide-y overflow-y-auto">
            {invoices.map((inv) => {
              const billTo = (inv.billTo as InvoiceBillTo | null) || { name: "Customer" };
              const cancelled = inv.status === "cancelled";
              return (
                <Link
                  key={inv.id}
                  href={`/invoices/consolidated/${inv.id}`}
                  className="flex min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                  data-testid={`row-consolidated-invoice-${inv.id}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{inv.invoiceNumber}</span>
                      {cancelled ? (
                        <Badge variant="outline" className="border-red-200 bg-red-50 px-1.5 py-0 text-[10px] text-red-700">
                          Cancelled
                        </Badge>
                      ) : null}
                    </div>
                    <p className="truncate text-sm">{billTo.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {periodLabel(inv.periodStart, inv.periodEnd)} · {inv.itemCount} shipment{inv.itemCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${cancelled ? "text-muted-foreground line-through" : ""}`}>
                      {formatInr(inv.totalAmount, 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {inv.createdAt ? format(new Date(inv.createdAt), "dd MMM yyyy") : ""}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function DocumentsInvoicesTab() {
  const [search, setSearch] = useState("");

  const { isCommandWorkspace, branchId } = useStaffAccess();
  const { data: shipmentRows, isLoading } = useQuery<ShipmentWithRelations[]>({
    queryKey: ["/api/shipments"],
    staleTime: 0,
  });
  const shipments = scopeHubRecords(shipmentRows, { isCommandWorkspace, branchId });

  const filtered = (shipments || []).filter((s) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.bookingNumber?.toLowerCase().includes(q) ||
      s.awbNumber?.toLowerCase().includes(q) ||
      s.senderName?.toLowerCase().includes(q) ||
      s.receiverName?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <ConsolidatedInvoicesCard />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Per-shipment invoices: generate invoices, print customer bills, and download PDF copies.
        </p>
        <Button variant="outline" asChild>
          <Link href="/bookings/new">
            <Plus className="mr-2 h-4 w-4" />
            New Booking
          </Link>
        </Button>
      </div>

      <div className="relative w-full sm:max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search by booking, AWB, or name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-invoice-search"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : filtered.length > 0 ? (
            <>
            <div className="divide-y divide-border md:hidden">
              {filtered.map((shipment) => (
                <div key={shipment.id} className="space-y-3 p-4" data-testid={`card-invoice-shipment-${shipment.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm font-semibold">{shipment.bookingNumber}</p>
                      <p className="text-xs text-muted-foreground">
                        {shipment.bookedAt ? format(new Date(shipment.bookedAt), "dd MMM yyyy") : "—"}
                        {shipment.awbNumber ? ` · AWB ${shipment.awbNumber}` : ""}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold">{formatCurrency(shipment.totalAmount)}</p>
                  </div>
                  <p className="text-sm">
                    {shipment.senderName}
                    <span className="text-muted-foreground"> ({shipment.senderCity || "—"})</span>
                    {" → "}
                    {shipment.receiverName}
                    <span className="text-muted-foreground"> ({shipment.receiverCity || "—"})</span>
                  </p>
                  <div className="flex gap-2">
                    <Button variant="default" size="sm" className="flex-1" asChild>
                      <Link href={`/shipments/${shipment.id}/bill`}>
                        <FileText className="mr-1.5 h-4 w-4" />
                        Bill
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" className="flex-1" asChild>
                      <Link href={`/shipments/${shipment.id}/invoice`}>
                        <Receipt className="mr-1.5 h-4 w-4" />
                        Invoice
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild aria-label="Download invoice PDF">
                      <Link href={`/shipments/${shipment.id}/invoice?download=1`}>
                        <Download className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild aria-label="Print label">
                      <Link href={`/shipments/${shipment.id}/label`}>
                        <Printer className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Booking #</TableHead>
                    <TableHead>AWB</TableHead>
                    <TableHead>Sender</TableHead>
                    <TableHead>Receiver</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((shipment) => (
                    <TableRow key={shipment.id} data-testid={`row-invoice-shipment-${shipment.id}`}>
                      <TableCell className="font-medium">{shipment.bookingNumber}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {shipment.awbNumber || "—"}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{shipment.senderName}</div>
                        <div className="text-xs text-muted-foreground">{shipment.senderCity || "—"}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{shipment.receiverName}</div>
                        <div className="text-xs text-muted-foreground">{shipment.receiverCity || "—"}</div>
                      </TableCell>
                      <TableCell className="font-medium">
                        {formatCurrency(shipment.totalAmount)}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {shipment.bookedAt
                          ? format(new Date(shipment.bookedAt), "dd MMM yyyy")
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1 flex-wrap">
                          <Button variant="default" size="sm" asChild>
                            <Link href={`/shipments/${shipment.id}/bill`}>
                              <FileText className="mr-1.5 h-4 w-4" />
                              Bill
                            </Link>
                          </Button>
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/shipments/${shipment.id}/invoice`}>
                              <Receipt className="mr-1.5 h-4 w-4" />
                              Invoice
                            </Link>
                          </Button>
                          <Button variant="outline" size="sm" asChild title="Download invoice PDF">
                            <Link href={`/shipments/${shipment.id}/invoice?download=1`}>
                              <Download className="h-4 w-4" />
                            </Link>
                          </Button>
                          <Button variant="ghost" size="sm" asChild title="Print label">
                            <Link href={`/shipments/${shipment.id}/label`}>
                              <Printer className="h-4 w-4" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          ) : (
            <EmptyState
              icon={Package}
              title="No shipments to invoice"
              description={search ? "Try a different search term" : "Create a booking first, then generate an invoice from here"}
              action={
                !search ? (
                  <Button asChild>
                    <Link href="/bookings/new">
                      <Plus className="mr-2 h-4 w-4" />
                      New Booking
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
