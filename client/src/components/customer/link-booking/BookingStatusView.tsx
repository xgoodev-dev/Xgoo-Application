import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarClock,
  Check,
  ChevronRight,
  Loader2,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Truck,
  User,
} from "lucide-react";
import { GoogleMapCanvas } from "@/components/maps/GoogleMapCanvas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEFAULT_PICKUP_SETTINGS, pickupSlotLabel } from "@shared/pickup-settings";
import { CUSTOMER_PICKUP_STAGES, type CustomerBookingStatus } from "@shared/link-booking";

function formatWhen(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function formatPickupDay(date: string | null) {
  if (!date) return "";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-zinc-200 bg-white p-4", className)}>{children}</section>;
}

function StageList({
  stages,
}: {
  stages: Array<{ key: string; label: string; detail?: string; state: "completed" | "current" | "upcoming" }>;
}) {
  return (
    <ol className="space-y-3">
      {stages.map((stage, index) => (
        <li key={stage.key} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                stage.state === "completed" && "border-primary bg-primary text-primary-foreground",
                stage.state === "current" && "border-primary bg-primary/10 text-primary",
                stage.state === "upcoming" && "border-zinc-200 bg-white text-zinc-400",
              )}
            >
              {stage.state === "completed" ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            {index < stages.length - 1 ? (
              <span className={cn("mt-1 w-px flex-1", stage.state === "completed" ? "bg-primary" : "bg-zinc-200")} />
            ) : null}
          </div>
          <div className="min-w-0 pb-1">
            <p className={cn("text-sm font-medium", stage.state === "upcoming" ? "text-zinc-400" : "text-zinc-900")}>
              {stage.label}
            </p>
            {stage.detail ? <p className="text-xs text-zinc-500">{stage.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function PickupCard({ status }: { status: CustomerBookingStatus }) {
  const pickup = status.pickup;
  if (!pickup) return null;
  const currentIndex = CUSTOMER_PICKUP_STAGES.findIndex((s) => s.key === pickup.stage);
  const slot = [formatPickupDay(status.request.pickupDate), status.request.pickupTimeSlot ? pickupSlotLabel(DEFAULT_PICKUP_SETTINGS, status.request.pickupTimeSlot) : ""]
    .filter(Boolean)
    .join(", ");
  const detailFor: Record<string, string | undefined> = {
    scheduled: slot || undefined,
    assigned: pickup.partner ? `${pickup.partner.name}${pickup.assignedAt ? ` · ${formatWhen(pickup.assignedAt)}` : ""}` : undefined,
    en_route: pickup.enRouteAt ? formatWhen(pickup.enRouteAt) : undefined,
    arrived: pickup.arrivedAt ? formatWhen(pickup.arrivedAt) : undefined,
    picked_up: pickup.pickedUpAt ? formatWhen(pickup.pickedUpAt) : undefined,
  };
  const partnerLive =
    pickup.partner && pickup.partner.lat !== null && pickup.partner.lng !== null
      ? { lat: pickup.partner.lat, lng: pickup.partner.lng, label: pickup.partner.name }
      : null;
  const home =
    status.request.pickupLat !== null && status.request.pickupLng !== null
      ? { lat: status.request.pickupLat, lng: status.request.pickupLng, label: "Pickup" }
      : null;

  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Doorstep pickup</p>
          <h3 className="mt-0.5 text-base font-semibold text-zinc-900" data-testid="text-pickup-status">
            {pickup.statusLabel}
          </h3>
        </div>
        <Truck className="h-5 w-5 shrink-0 text-zinc-400" />
      </div>

      {slot ? (
        <p className="mb-3 flex items-center gap-2 text-sm text-zinc-700">
          <CalendarClock className="h-4 w-4 text-zinc-400" /> Scheduled: {slot}
        </p>
      ) : null}

      {pickup.partner ? (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-zinc-500">
              <User className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-zinc-900">{pickup.partner.name}</p>
              <p className="text-xs text-zinc-500">Your pickup partner</p>
            </div>
          </div>
          {pickup.partner.phone ? (
            <Button asChild size="sm" variant="outline" className="shrink-0 rounded-full">
              <a href={`tel:${pickup.partner.phone}`} data-testid="link-call-pickup-partner">
                <Phone className="mr-1 h-3.5 w-3.5" /> Call
              </a>
            </Button>
          ) : null}
        </div>
      ) : null}

      {partnerLive && home ? (
        <div className="mb-3 overflow-hidden rounded-xl border border-zinc-200" style={{ height: 200 }}>
          <GoogleMapCanvas
            pickup={partnerLive}
            destination={home}
            showRoute={false}
            minHeight={200}
            markerDraggable={false}
            testId="map-pickup-partner-live"
          />
        </div>
      ) : null}
      {partnerLive && pickup.partner?.lastFixAt ? (
        <p className="-mt-2 mb-3 text-[11px] text-zinc-500">Partner location updated {formatWhen(pickup.partner.lastFixAt)}</p>
      ) : null}

      <StageList
        stages={CUSTOMER_PICKUP_STAGES.map((stage, index) => ({
          key: stage.key,
          label: stage.label,
          detail: index <= currentIndex ? detailFor[stage.key] : undefined,
          state: index < currentIndex ? "completed" : index === currentIndex ? "current" : "upcoming",
        }))}
      />
    </Card>
  );
}

function DropInCard({ status }: { status: CustomerBookingStatus }) {
  const store = status.store;
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Building2 className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">In-store drop-in</p>
          <h3 className="mt-0.5 text-base font-semibold text-zinc-900">
            {status.shipment ? "Parcel received at the store" : `Hand the parcel to staff at ${store?.name || "the store"}`}
          </h3>
          {store?.address ? <p className="mt-1 text-sm text-zinc-600">{store.address}</p> : null}
          {!status.shipment ? (
            <p className="mt-1 text-xs text-zinc-500">Show booking number {status.request.requestNumber} at the counter.</p>
          ) : null}
          {store?.lat !== null && store?.lat !== undefined && store.lng !== null ? (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              <MapPin className="h-3.5 w-3.5" /> Directions in Google Maps
            </a>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function useBookingStatus(token: string | null | undefined, bookingId: string | null | undefined) {
  return useQuery({
    queryKey: ["/api/customer/bookings", bookingId, "status", token],
    enabled: Boolean(token && bookingId),
    refetchInterval: (query) => {
      const data = query.state.data as CustomerBookingStatus | undefined;
      if (data?.tracking.isDelivered || data?.tracking.isRejected) return false;
      return data?.pickup && ["accepted", "en_route", "assigned"].includes(data.pickup.status) ? 15000 : 30000;
    },
    queryFn: async () => {
      const res = await fetch(`/api/customer/bookings/${encodeURIComponent(bookingId!)}/status`, {
        headers: { "x-customer-token": token! },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { message?: string }).message || "Could not load booking");
      return json as CustomerBookingStatus;
    },
  });
}

/** After booking: booking status → pickup progress (doorstep) → shipment tracking. */
export function BookingStatusView({
  token,
  bookingId,
  onBookAnother,
  onAllBookings,
}: {
  token: string;
  bookingId: string;
  onBookAnother?: () => void;
  onAllBookings?: () => void;
}) {
  const query = useBookingStatus(token, bookingId);
  const status = query.data;

  if (query.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (query.isError || !status) {
    return (
      <div className="mx-auto max-w-lg space-y-3 px-4 py-10 text-center">
        <p className="text-sm text-zinc-600">{(query.error as Error | null)?.message || "Could not load this booking."}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" /> Try again
        </Button>
      </div>
    );
  }

  const trackRef = status.shipment?.bookingNumber;

  return (
    <div className="mx-auto w-full max-w-lg space-y-3 px-4 py-5" data-testid="booking-status-view">
      <Card className="border-primary/30 bg-primary/5">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Booking</p>
        <div className="mt-1 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xl font-bold text-zinc-900" data-testid="text-status-request-number">
              {status.request.requestNumber}
            </p>
            <p className="mt-0.5 text-sm font-medium text-zinc-800" data-testid="text-status-overall">
              {status.tracking.overallStatusLabel}
            </p>
            <p className="text-xs text-zinc-600">{status.tracking.currentStatusDetail}</p>
          </div>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="rounded-full p-2 text-zinc-500 hover:bg-white"
            aria-label="Refresh status"
          >
            <RefreshCw className={cn("h-4 w-4", query.isFetching && "animate-spin")} />
          </button>
        </div>
        <div className="mt-3 grid gap-1 text-xs text-zinc-600">
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" /> To {status.request.receiverName}
            {status.request.receiverCity ? `, ${status.request.receiverCity}` : ""}
          </p>
          <p className="flex items-center gap-1.5">
            <Package className="h-3.5 w-3.5 shrink-0" />
            {[status.request.weight ? `${status.request.weight} kg` : null, status.request.contentDescription]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </Card>

      {status.collectionMode === "doorstep_pickup" ? <PickupCard status={status} /> : <DropInCard status={status} />}

      <Card>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Shipment</p>
            <h3 className="mt-0.5 text-base font-semibold text-zinc-900">
              {status.shipment ? `Booking ID ${status.shipment.bookingNumber}` : "Shipment not created yet"}
            </h3>
            {!status.shipment ? (
              <p className="text-xs text-zinc-500">
                {status.collectionMode === "doorstep_pickup"
                  ? "Tracking starts once your parcel is picked up and booked."
                  : "Tracking starts once staff book your parcel at the counter."}
              </p>
            ) : null}
          </div>
        </div>
        <StageList
          stages={status.tracking.steps.map((step) => ({
            key: step.key,
            label: step.label,
            detail: [step.location, step.timestamp ? formatWhen(step.timestamp) : null].filter(Boolean).join(" · ") || undefined,
            state: step.state,
          }))}
        />
        {trackRef ? (
          <Button asChild className="mt-4 w-full rounded-xl">
            <a href={`/track/${encodeURIComponent(trackRef)}`} data-testid="link-track-shipment">
              Track where the parcel is <ChevronRight className="ml-1 h-4 w-4" />
            </a>
          </Button>
        ) : null}
      </Card>

      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
        {onAllBookings ? (
          <Button variant="outline" className="flex-1 rounded-xl" onClick={onAllBookings} data-testid="button-all-bookings">
            All my bookings
          </Button>
        ) : null}
        {onBookAnother ? (
          <Button variant="outline" className="flex-1 rounded-xl" onClick={onBookAnother} data-testid="button-book-another">
            Book another parcel
          </Button>
        ) : null}
      </div>
    </div>
  );
}
