import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Fuel, IndianRupee, Loader2, Route, Wallet } from "lucide-react";
import {
  PICKUP_VEHICLE_TYPES,
  VEHICLE_MILEAGE_KM_PER_LITRE,
  type PickupFuelClaimStatus,
  type PickupVehicleType,
} from "@shared/pickup-fuel";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  LoadingState,
  PageSection,
  StatGrid,
  StatTile,
} from "@/components/layout/hub-page";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCanManagePickups } from "@/hooks/use-hub-staff";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

type FuelRate = {
  officeId: string;
  vehicleType: PickupVehicleType | string;
  mileageKmPerLitre: string;
  fuelPricePerLitre: string;
};

type FuelClaim = {
  id: string;
  partnerName: string;
  partnerPhone: string;
  distanceKm: string;
  fuelLitres: string;
  amount: string;
  status: PickupFuelClaimStatus;
  notes?: string | null;
  reviewNotes?: string | null;
  requestedAt?: string | null;
};

function vehicleLabel(type: string) {
  switch (type) {
    case "bike":
      return "Bike";
    case "scooter":
      return "Scooter";
    case "auto":
      return "Auto";
    case "van":
      return "Van";
    default:
      return type;
  }
}

function statusLabel(status: PickupFuelClaimStatus) {
  switch (status) {
    case "requested":
      return "Requested";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "paid":
      return "Paid";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function PickupFuelDesk() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { allowed: canManagePickups, isSuperAdmin } = useCanManagePickups();
  // One rate applies to every store, so only Command edits it.
  const canEditRates = isSuperAdmin;
  const [mileage, setMileage] = useState("");
  const [price, setPrice] = useState("");
  const [vehicleType, setVehicleType] = useState<PickupVehicleType | "">("");
  const [filter, setFilter] = useState<PickupFuelClaimStatus | "all">("requested");

  const rates = useQuery<FuelRate>({
    queryKey: ["/api/pickup-fuel/rates"],
    enabled: canManagePickups,
  });
  const claims = useQuery<FuelClaim[]>({
    queryKey: ["/api/pickup-fuel/claims"],
    enabled: canManagePickups,
    refetchInterval: 30_000,
  });

  const rate = rates.data;
  const filledMileage = mileage || rate?.mileageKmPerLitre || String(VEHICLE_MILEAGE_KM_PER_LITRE.bike);
  const filledPrice = price || rate?.fuelPricePerLitre || "105";
  const filledVehicle = (vehicleType || rate?.vehicleType || "bike") as PickupVehicleType;
  const perKm = Number(filledPrice) / Math.max(Number(filledMileage) || 1, 1);

  const saveRates = useMutation({
    mutationFn: () =>
      apiRequest("PATCH", "/api/pickup-fuel/rates", {
        vehicleType: filledVehicle,
        mileageKmPerLitre: Number(filledMileage),
        fuelPricePerLitre: Number(filledPrice),
      }),
    onSuccess: () => {
      toast({ title: "Fuel rates saved", description: "New duties use these rates." });
      setMileage("");
      setPrice("");
      setVehicleType("");
      void queryClient.invalidateQueries({ queryKey: ["/api/pickup-fuel/rates"] });
    },
    onError: (error: Error) =>
      toast({ title: "Could not save rates", description: error.message, variant: "destructive" }),
  });

  const review = useMutation({
    mutationFn: ({ id, status }: { id: string; status: PickupFuelClaimStatus }) =>
      apiRequest("PATCH", `/api/pickup-fuel/claims/${id}`, { status }),
    onSuccess: (_data, variables) => {
      toast({ title: `Fuel request ${statusLabel(variables.status).toLowerCase()}` });
      void queryClient.invalidateQueries({ queryKey: ["/api/pickup-fuel/claims"] });
    },
    onError: (error: Error) =>
      toast({ title: "Could not update request", description: error.message, variant: "destructive" }),
  });

  if (!canManagePickups) return null;

  const all = claims.data || [];
  const sum = (status: PickupFuelClaimStatus) =>
    all.filter((claim) => claim.status === status).reduce((total, claim) => total + Number(claim.amount || 0), 0);
  const count = (status: PickupFuelClaimStatus) => all.filter((claim) => claim.status === status).length;
  const visible = filter === "all" ? all : all.filter((claim) => claim.status === filter);
  const money = (value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

  return (
    <div className="space-y-4">
      <StatGrid>
        <StatTile
          label="To review"
          value={count("requested")}
          hint={money(sum("requested"))}
          icon={Fuel}
          tone={count("requested") ? "warning" : "default"}
          loading={claims.isLoading}
          onClick={() => setFilter("requested")}
          active={filter === "requested"}
        />
        <StatTile
          label="Approved, to pay"
          value={money(sum("approved"))}
          hint={`${count("approved")} request${count("approved") === 1 ? "" : "s"}`}
          icon={Wallet}
          tone="primary"
          loading={claims.isLoading}
          onClick={() => setFilter("approved")}
          active={filter === "approved"}
        />
        <StatTile
          label="Paid"
          value={money(sum("paid"))}
          hint={`${count("paid")} request${count("paid") === 1 ? "" : "s"}`}
          icon={CheckCircle2}
          tone="success"
          loading={claims.isLoading}
          onClick={() => setFilter("paid")}
          active={filter === "paid"}
        />
        <StatTile
          label="Fuel cost per km"
          value={`₹${perKm.toFixed(2)}`}
          hint={`${vehicleLabel(filledVehicle)} · ${filledMileage} km/L · ₹${filledPrice}/L`}
          icon={Route}
          loading={rates.isLoading}
        />
      </StatGrid>

      <PageSection
        title="Fuel requests"
        description="Partners' kilometres are tracked from duty sign-in to sign-out. Approve a request, then mark it paid once you've paid them."
        actions={
          <Select value={filter} onValueChange={(value) => setFilter(value as PickupFuelClaimStatus | "all")}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="requested">To review</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        }
      >
        {claims.isLoading ? (
          <LoadingState rows={3} />
        ) : visible.length === 0 ? (
          <EmptyState
            compact
            icon={Fuel}
            title={filter === "requested" ? "Nothing to review" : "No fuel requests here"}
            description="Fuel requests from your pickup partners appear here."
          />
        ) : (
          <ul className="divide-y">
            {visible.map((claim) => (
              <li key={claim.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {claim.partnerName}
                    <span className="ml-2 text-sm font-normal text-muted-foreground">{claim.partnerPhone}</span>
                  </p>
                  <p className="text-sm tabular-nums text-muted-foreground">
                    {claim.requestedAt ? `${new Date(claim.requestedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ` : ""}
                    {Number(claim.distanceKm).toFixed(1)} km · {Number(claim.fuelLitres).toFixed(2)} L ·{" "}
                    <span className="font-semibold text-foreground">₹{Number(claim.amount).toFixed(2)}</span>
                  </p>
                  {claim.notes ? <p className="text-sm text-muted-foreground">“{claim.notes}”</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      claim.status === "paid"
                        ? "border-emerald-300 text-emerald-700"
                        : claim.status === "requested"
                          ? "border-amber-300 text-amber-700"
                          : claim.status === "rejected"
                            ? "border-rose-300 text-rose-700"
                            : undefined
                    }
                  >
                    {statusLabel(claim.status)}
                  </Badge>
                  {claim.status === "requested" ? (
                    <>
                      <Button size="sm" onClick={() => review.mutate({ id: claim.id, status: "approved" })} disabled={review.isPending}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => review.mutate({ id: claim.id, status: "rejected" })}
                        disabled={review.isPending}
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {claim.status === "approved" ? (
                    <Button size="sm" onClick={() => review.mutate({ id: claim.id, status: "paid" })} disabled={review.isPending}>
                      <IndianRupee className="mr-1 h-3.5 w-3.5" />
                      Mark paid
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </PageSection>

      <PageSection
        title="Fuel rates"
        description={
          canEditRates
            ? "Used for every store's pickup partners. Changes apply to duties started after you save."
            : `Set by ${XGOO_MODULES.command.name} for every store. Ask them if the fuel price changes.`
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Vehicle</Label>
            <Select
              value={filledVehicle}
              disabled={!canEditRates}
              onValueChange={(value) => {
                const next = value as PickupVehicleType;
                setVehicleType(next);
                if (!mileage) setMileage(String(VEHICLE_MILEAGE_KM_PER_LITRE[next]));
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PICKUP_VEHICLE_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {vehicleLabel(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pickup-mileage">Mileage (km/L)</Label>
            <Input
              id="pickup-mileage"
              value={mileage || rate?.mileageKmPerLitre || ""}
              onChange={(event) => setMileage(event.target.value)}
              inputMode="decimal"
              disabled={!canEditRates}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pickup-fuel-price">Fuel price (₹/L)</Label>
            <Input
              id="pickup-fuel-price"
              value={price || rate?.fuelPricePerLitre || ""}
              onChange={(event) => setPrice(event.target.value)}
              inputMode="decimal"
              disabled={!canEditRates}
            />
          </div>
          {canEditRates ? (
            <div className="flex items-end">
              <Button className="w-full" disabled={saveRates.isPending} onClick={() => saveRates.mutate()}>
                {saveRates.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save rates
              </Button>
            </div>
          ) : null}
        </div>
      </PageSection>
    </div>
  );
}
