import { useState } from "react";
import { EmptyState } from "@/components/layout/hub-page";
import { useParams, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeft,
  Package,
  Printer,
  Receipt,
  FileText,
  Loader2,
  Download,
  Pencil,
  UserPlus,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { PartnerSyncPanel } from "@/components/shipments/PartnerSyncPanel";
import { ShipmentWhatsAppPanel } from "@/components/shipments/ShipmentWhatsAppPanel";
import { ShipmentStaffTasks } from "@/components/shipments/ShipmentStaffTasks";
import {
  CustomerTypeBadge,
  ShipmentCustomerDialog,
  customerAddressLine,
  type ShipmentPartyRole,
} from "@/components/shipments/ShipmentCustomer";
import {
  PARTNER_SYNC_STATUS_LABELS,
  type PartnerSyncStatus,
} from "@shared/partner-sync";
import {
  isPartnerPulledSource,
  shipmentImportSourceLabel,
} from "@shared/partner-import";
import type { ShipmentWithRelations } from "@shared/schema";
import {
  openPartnerLabel,
  partnerLabelAvailabilityId,
  probePartnerLabels,
  type PartnerLabelKind,
} from "@/lib/partner-labels";
import { RecordActivity } from "@/components/staff/RecordActivity";

const statusColors: Record<string, string> = {
  booked: "bg-amber-100 text-amber-700 dark:bg-zinc-800 dark:text-zinc-200",
  picked_up: "bg-blue-100 text-blue-700 dark:bg-zinc-800 dark:text-blue-400",
  in_transit: "bg-purple-100 text-purple-700 dark:bg-zinc-800 dark:text-purple-300",
  delivered: "bg-green-100 text-green-700 dark:bg-zinc-800 dark:text-green-400",
  cancelled: "bg-red-100 text-red-700 dark:bg-zinc-800 dark:text-red-400",
};

const statusLabels: Record<string, string> = {
  booked: "Booked",
  picked_up: "Picked Up",
  in_transit: "In Transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function formatCurrency(amount: string | number) {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  if (!Number.isFinite(num)) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(0);
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function moneyValue(value: string | number | null | undefined): number {
  const num = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(num) ? num : 0;
}

function partnerAmountOf(shipment: ShipmentWithRelations): number {
  const shipping = moneyValue(shipment.shippingCharges);
  if (shipping > 0) return shipping;
  const base = moneyValue(shipment.baseAmount);
  if (base > 0) return base;
  if (isPartnerPulledSource(shipment.importSource)) {
    return moneyValue(shipment.totalAmount);
  }
  return 0;
}

function AddressBlock({
  title,
  name,
  phone,
  email,
  address,
  addressLine2,
  landmark,
  city,
  state,
  pincode,
  country,
}: {
  title: string;
  name: string;
  phone: string;
  email?: string | null;
  address: string;
  addressLine2?: string | null;
  landmark?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  country?: string | null;
}) {
  const phoneDigits = (phone || "").replace(/\D/g, "");
  const phoneLabel = phoneDigits && !/^0+$/.test(phoneDigits) ? phone : "Not provided by partner";
  const placeLine = [city, state, pincode, country].filter(Boolean).join(", ");
  const addressLooksLikePlace =
    address &&
    placeLine &&
    address.trim().toLowerCase() === placeLine.trim().toLowerCase();

  return (
    <div>
      <h4 className="mb-2 text-sm font-medium text-muted-foreground">{title}</h4>
      <p className="font-medium">{name}</p>
      <p className="text-sm text-muted-foreground">{phoneLabel}</p>
      {email ? <p className="text-sm text-muted-foreground">{email}</p> : null}
      {address && !addressLooksLikePlace ? <p className="mt-1 text-sm">{address}</p> : null}
      {addressLine2 ? <p className="text-sm">{addressLine2}</p> : null}
      {landmark ? <p className="text-sm text-muted-foreground">Landmark: {landmark}</p> : null}
      <p className="text-sm text-muted-foreground">{placeLine || "—"}</p>
    </div>
  );
}

export default function ShipmentDetailPage() {
  const params = useParams<{ id: string }>();
  const { toast } = useToast();
  const [labelLoading, setLabelLoading] = useState<PartnerLabelKind | null>(null);
  const [partyDialog, setPartyDialog] = useState<{
    role: ShipmentPartyRole;
    mode: "search" | "edit";
  } | null>(null);

  const { data: shipment, isLoading, error } = useQuery<ShipmentWithRelations>({
    queryKey: ["/api/shipments", params.id],
    enabled: !!params.id,
    staleTime: 0,
  });

  const awbForProbe = (shipment?.externalAwb || shipment?.awbNumber || "").trim();
  const isWfShipment =
    Boolean(shipment) &&
    (shipment!.importSource === "world_first" ||
      /world\s*first/i.test(shipment!.courierPartner?.name || "") ||
      /^wf/i.test(shipment!.courierPartner?.code || ""));
  const { data: wfDocProbe } = useQuery({
    queryKey: ["/api/shipments", params.id, "partner-labels", "probe"],
    queryFn: () => probePartnerLabels(params.id!),
    enabled: Boolean(params.id) && isWfShipment && Boolean(awbForProbe) && !/^ORD-/i.test(awbForProbe),
    staleTime: 30_000,
  });
  const wfAvailable = new Set(wfDocProbe?.available || []);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <Button variant="ghost" asChild>
          <Link href="/shipments">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to shipments
          </Link>
        </Button>
        <EmptyState icon={Package} title="Shipment not found" description="It may have been removed or you may not have access to this store." />
      </div>
    );
  }

  const syncStatus = (shipment.partnerSyncStatus ?? "pending") as PartnerSyncStatus;
  const partnerAmt = partnerAmountOf(shipment);

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5 sm:space-y-6">
      <div className="flex min-w-0 flex-col gap-4 border-b border-border pb-4 sm:pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <Button variant="ghost" size="sm" className="-ml-2 mb-1" asChild>
            <Link href="/shipments">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Shipments
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="break-all font-mono text-xl font-semibold tracking-tight sm:text-2xl" data-testid="text-shipment-booking">
              {shipment.bookingNumber}
            </h1>
            <Badge variant="secondary" className={statusColors[shipment.status]}>
              {statusLabels[shipment.status]}
            </Badge>
            <Badge variant="outline">{PARTNER_SYNC_STATUS_LABELS[syncStatus]}</Badge>
            {isPartnerPulledSource(shipment.importSource) ? (
              <Badge
                variant="outline"
                className="border-primary/40 bg-primary/10 text-primary"
                data-testid="badge-import-source"
              >
                {shipmentImportSourceLabel(shipment.importSource)}
              </Badge>
            ) : null}
          </div>
          <p className="break-words text-sm leading-relaxed text-muted-foreground">
            {shipment.xgooOrderId ? (
              <>
                XGoo ID <span className="font-mono font-semibold text-foreground">{shipment.xgooOrderId}</span>
                {" · "}
              </>
            ) : null}
            {shipment.channelOrderId ? (
              <>
                Order ID <span className="font-mono font-semibold text-foreground">{shipment.channelOrderId}</span>
                {" · "}
              </>
            ) : null}
            AWB{" "}
            <span className="font-mono font-semibold text-foreground">
              {shipment.externalAwb || shipment.awbNumber || "—"}
            </span>
            {" · "}
            {shipment.courierPartner?.name ?? "No partner"} ·{" "}
            {shipment.bookedAt
              ? format(new Date(shipment.bookedAt), "dd MMM yyyy, HH:mm")
              : "—"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/shipments/${shipment.id}/label`}>
              <Printer className="mr-2 h-4 w-4" />
              Hub label
            </Link>
          </Button>
          {(() => {
            const awb = (shipment.externalAwb || shipment.awbNumber || "").trim();
            const hasAwb = Boolean(awb) && !/^ORD-/i.test(awb);
            const isWf =
              shipment.importSource === "world_first" ||
              /world\s*first/i.test(shipment.courierPartner?.name || "") ||
              /^wf/i.test(shipment.courierPartner?.code || "");
            const isDel =
              shipment.importSource === "delhivery" ||
              /delhivery/i.test(shipment.courierPartner?.name || "") ||
              /delhivery/i.test(shipment.courierPartner?.code || "");
            if (!hasAwb || (!isWf && !isDel)) return null;
            const openLabel = async (kind: PartnerLabelKind) => {
              setLabelLoading(kind);
              try {
                const result = await openPartnerLabel(shipment.id, kind);
                const titles: Record<PartnerLabelKind, string> = {
                  shipping: "Print AWB ready",
                  printAwb: "Print AWB ready",
                  vendor: "Vendor AWB ready",
                  box: "Label ready",
                  invoice: "Invoice ready",
                  authority: "Authority Letter ready",
                  vendorInvoice: "Vendor Invoice ready",
                };
                toast({
                  title: titles[kind],
                  description: result.forwardingNo
                    ? `AWB ${result.awb} · Vendor ${result.forwardingNo}`
                    : `AWB ${result.awb}`,
                });
              } catch (err) {
                toast({
                  title: "Could not open label",
                  description: err instanceof Error ? err.message : "Label download failed",
                  variant: "destructive",
                });
              } finally {
                setLabelLoading(null);
              }
            };
            const wfDocs = [
              ["authority", "Authority Letter"],
              ["printAwb", "Print AWB"],
              ["box", "Label"],
              ["invoice", "Invoice"],
              ["vendor", "Vendor AWB"],
              ["vendorInvoice", "Vendor Invoice"],
            ] as const;
            return (
              <>
                {isWf ? (
                  wfDocs.map(([kind, label]) => {
                    const availabilityId = partnerLabelAvailabilityId(kind);
                    const known = wfDocProbe != null;
                    const ready = !known || wfAvailable.has(availabilityId);
                    return (
                      <Button
                        key={kind}
                        variant="outline"
                        size="sm"
                        title={
                          ready
                            ? undefined
                            : `${label} is not on Xpresion for this AWB yet.`
                        }
                        disabled={labelLoading != null || !ready}
                        onClick={() => void openLabel(kind)}
                      >
                        {labelLoading === kind ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="mr-2 h-4 w-4" />
                        )}
                        {label}
                      </Button>
                    );
                  })
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={labelLoading != null}
                    onClick={() => void openLabel("shipping")}
                  >
                    {labelLoading === "shipping" ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    Packing slip
                  </Button>
                )}
              </>
            );
          })()}
          <Button variant="outline" size="sm" asChild>
            <Link href={`/shipments/${shipment.id}/bill`}>
              <FileText className="mr-2 h-4 w-4" />
              Bill
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/shipments/${shipment.id}/invoice`}>
              <Receipt className="mr-2 h-4 w-4" />
              Invoice
            </Link>
          </Button>
        </div>
      </div>

      {isPartnerPulledSource(shipment.importSource) ? (
        <Card className="border-primary/30 bg-primary/5" data-testid="card-partner-pulled">
          <CardContent className="space-y-1 p-4 text-sm">
            <p className="font-semibold text-foreground">
              {shipmentImportSourceLabel(shipment.importSource)}
            </p>
            <p className="text-muted-foreground">
              This record was imported from the courier partner API into Hub. AWB, order ID, and charges
              below reflect the partner booking — not a new Hub create.
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-xs text-foreground/80">
              <span>
                AWB: <span className="font-mono font-medium">{shipment.externalAwb || shipment.awbNumber || "—"}</span>
              </span>
              <span>
                Order ID: <span className="font-mono font-medium">{shipment.channelOrderId || "—"}</span>
              </span>
              <span>
                Partner amt:{" "}
                <span className="font-medium">
                  {partnerAmt > 0 ? formatCurrency(partnerAmt) : "—"}
                </span>
              </span>
              <span>
                Total: <span className="font-medium">{formatCurrency(shipment.totalAmount)}</span>
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <PartnerSyncPanel shipment={shipment} />

      <ShipmentWhatsAppPanel shipment={shipment} />
      <ShipmentStaffTasks shipmentId={shipment.id} />

      <div className="grid gap-4 lg:grid-cols-2">
        {(
          [
            {
              role: "shipper" as const,
              label: "From",
              hint: "Who asked XGoo to move this parcel. XGoo is the courier — not the sender.",
              party: shipment.bookedByCustomer,
              empty: "No From customer yet. Link who is sending with us.",
              testId: "card-shipment-from",
            },
            {
              role: "consignee" as const,
              label: "To",
              hint: "Who receives this parcel. Saved separately from From.",
              party: shipment.receiverCustomer,
              empty: "No To customer yet. Link who this parcel is for.",
              testId: "card-shipment-to",
            },
          ] as const
        ).map(({ role, label, hint, party, empty, testId }) => (
          <Card key={role} data-testid={testId}>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{label}</p>
                  {party ? (
                    <>
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        <span className="truncate">{party.name}</span>
                        <CustomerTypeBadge type={party.customerType} />
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {party.phone}
                        {party.gstNumber ? ` · GST ${party.gstNumber}` : ""}
                      </p>
                      {customerAddressLine(party) ? (
                        <p className="mt-0.5 text-sm" data-testid={`text-shipment-${role}-address`}>
                          {customerAddressLine(party)}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-muted-foreground">No address saved on this customer.</p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">{empty}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {party ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPartyDialog({ role, mode: "edit" })}
                    data-testid={`button-edit-${role}-details`}
                  >
                    <Pencil className="mr-2 h-4 w-4" />
                    Edit details
                  </Button>
                ) : null}
                <Button
                  variant={party ? "outline" : "default"}
                  size="sm"
                  onClick={() => setPartyDialog({ role, mode: "search" })}
                  data-testid={`button-edit-shipment-${role}`}
                >
                  <UserPlus className="mr-2 h-4 w-4" />
                  {party ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <ShipmentCustomerDialog
        shipment={shipment}
        open={partyDialog != null}
        onOpenChange={(open) => {
          if (!open) setPartyDialog(null);
        }}
        initialMode={partyDialog?.mode ?? "search"}
        role={partyDialog?.role ?? "shipper"}
      />

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" />
              Shipment details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              {shipment.xgooOrderId ? (
                <div className="col-span-2">
                  <span className="text-muted-foreground">XGoo ID</span>
                  <p className="font-mono font-semibold tracking-wide">{shipment.xgooOrderId}</p>
                </div>
              ) : null}
              {shipment.channelOrderId ? (
                <div>
                  <span className="text-muted-foreground">Partner order ID</span>
                  <p className="font-mono font-semibold tracking-wide">{shipment.channelOrderId}</p>
                </div>
              ) : null}
              <div>
                <span className="text-muted-foreground">AWB</span>
                <p className="font-mono font-semibold">{shipment.externalAwb || shipment.awbNumber || "—"}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Scope</span>
                <p className="font-medium capitalize">
                  {shipment.shipmentType === "international" ? "International" : "Domestic"}
                  {shipment.destinationCountry ? ` · ${shipment.destinationCountry}` : ""}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Contents</span>
                <p
                  className={
                    shipment.contentCategory === "medicine"
                      ? "font-semibold text-emerald-700 dark:text-emerald-300"
                      : "font-medium"
                  }
                  data-testid="text-content-category"
                >
                  {shipment.contentCategory === "medicine"
                    ? "Medicine (medical shipment)"
                    : shipment.contentCategory === "document"
                      ? "Documents"
                      : "General"}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Order payment</span>
                <p className="font-medium capitalize">{shipment.orderPaymentType || "prepaid"}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Weight</span>
                <p className="font-medium">{shipment.weight} kg</p>
              </div>
              <div>
                <span className="text-muted-foreground">Service</span>
                <p className="font-medium capitalize">{shipment.serviceType}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Pieces</span>
                <p className="font-medium">{shipment.numberOfPieces ?? 1}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Partner amount</span>
                <p className="font-medium">
                  {partnerAmt > 0 ? formatCurrency(partnerAmt) : "—"}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Total amount</span>
                <p className="font-medium">{formatCurrency(shipment.totalAmount)}</p>
              </div>
            </div>
            {shipment.contentDescription && (
              <div className="text-sm">
                <span className="text-muted-foreground">Contents</span>
                <p>{shipment.contentDescription}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Addresses</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <AddressBlock
              title="Pickup address"
              name={shipment.senderName}
              phone={shipment.senderPhone}
              email={shipment.senderEmail}
              address={shipment.senderAddress}
              addressLine2={shipment.senderAddressLine2}
              landmark={shipment.senderLandmark}
              city={shipment.senderCity}
              state={shipment.senderState}
              pincode={shipment.senderPincode}
              country={shipment.senderCountry}
            />
            <AddressBlock
              title="Delivery address"
              name={shipment.receiverName}
              phone={shipment.receiverPhone}
              email={shipment.receiverEmail}
              address={shipment.receiverAddress}
              addressLine2={shipment.receiverAddressLine2}
              landmark={shipment.receiverLandmark}
              city={shipment.receiverCity}
              state={shipment.receiverState}
              pincode={shipment.receiverPincode}
              country={shipment.receiverCountry}
            />
          </CardContent>
        </Card>
      </div>
      <RecordActivity entityId={shipment.id} />
    </div>
  );
}
