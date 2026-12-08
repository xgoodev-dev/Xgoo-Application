import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, Radio } from "lucide-react";
import type { PickupLivePartner } from "@shared/pickup-live";
import { GoogleMapCanvas, type FleetMapMarker } from "@/components/maps/GoogleMapCanvas";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useCanManagePickups } from "@/hooks/use-hub-staff";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

function rupees(value: number) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function minutesLabel(value: number) {
  if (value < 60) return `${Math.round(value)} min`;
  const hours = Math.floor(value / 60);
  const mins = Math.round(value % 60);
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

export function PickupLiveDesk() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isCommandWorkspace } = useStaffAccess();
  const { allowed: canManageHubStaff } = useCanManagePickups();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const live = useQuery<PickupLivePartner[]>({
    queryKey: ["/api/pickup-partners/live"],
    enabled: canManageHubStaff,
    refetchInterval: 8000,
  });

  const partners = live.data || [];
  const selected = partners.find((partner) => partner.id === selectedId) || partners.find((partner) => partner.onDuty) || partners[0];

  const markers = useMemo<FleetMapMarker[]>(
    () =>
      partners
        .filter((partner) => partner.lastLat != null && partner.lastLng != null)
        .map((partner) => ({
          id: partner.id,
          lat: partner.lastLat as number,
          lng: partner.lastLng as number,
          label: partner.name,
          letter: partner.name.slice(0, 1).toUpperCase(),
          color: partner.onDuty ? "#FF4907" : "#71717A",
        })),
    [partners],
  );

  const sendDemo = useMutation({
    mutationFn: (partnerId: string) => apiRequest("POST", `/api/pickup-partners/${partnerId}/demo-job`),
    onSuccess: async () => {
      toast({
        title: "Demo pickup assigned",
        description: "It will appear on this partner’s New jobs list with a map pin.",
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/pickup-partners/live"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/booking-requests"] });
    },
    onError: (error: Error) =>
      toast({ title: "Could not assign demo pickup", description: error.message, variant: "destructive" }),
  });

  if (!canManageHubStaff) return null;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Live pickup movement</CardTitle>
          <CardDescription>
            {isCommandWorkspace
              ? `See where ${XGOO_MODULES.pickup.name} partners are now, plus today’s kilometres, fuel, and collections.`
              : `Watch this store’s ${XGOO_MODULES.pickup.name} partners move, and keep a record of kilometres, fuel, and pickups.`}
          </CardDescription>
        </div>
        {selected ? (
          <Button
            variant="outline"
            className="w-full shrink-0 sm:w-auto"
            disabled={sendDemo.isPending || selected.status !== "active"}
            onClick={() => sendDemo.mutate(selected.id)}
          >
            {sendDemo.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Send demo pickup
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-5">
        <div className="min-w-0 overflow-hidden border lg:col-span-3">
          <GoogleMapCanvas
            fleetMarkers={markers}
            selectedMarkerId={selected?.id}
            onMarkerSelect={setSelectedId}
            markerDraggable={false}
            showRoute={false}
            minHeight={420}
            center={markers[0] || { lat: 17.4487856, lng: 78.3638547 }}
            zoom={12}
          />
        </div>
        <div className="flex min-w-0 flex-col lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Partners</h3>
            {partners.length > 0 ? (
              <span className="text-xs text-muted-foreground">
                {partners.filter((partner) => partner.onDuty).length} of {partners.length} on duty
              </span>
            ) : null}
          </div>
          {live.isLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading partners…
            </div>
          ) : partners.length === 0 ? (
            <p className="border border-dashed p-4 text-sm text-muted-foreground">
              No activated pickup partners yet. Activate an account, then they appear here once they start duty.
            </p>
          ) : (
            <div className="space-y-2 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
              {partners.map((partner) => {
                const active = selected?.id === partner.id;
                return (
                  <button
                    key={partner.id}
                    type="button"
                    onClick={() => setSelectedId(partner.id)}
                    className={`flex w-full flex-col gap-3 border p-3 text-left transition ${
                      active ? "border-primary/50 bg-primary/5" : "bg-background hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center text-sm font-semibold ${
                          partner.onDuty ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {partner.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <p className="truncate font-medium">{partner.name}</p>
                          <div className="flex items-center gap-1.5">
                            <Badge variant={partner.onDuty ? "default" : "outline"} className="whitespace-nowrap">
                              {partner.onDuty ? (
                                <span className="inline-flex items-center gap-1">
                                  <Radio className="h-3 w-3" />
                                  On duty
                                </span>
                              ) : (
                                "Off duty"
                              )}
                            </Badge>
                            <Badge variant="outline" className="capitalize">{partner.availability}</Badge>
                          </div>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {partner.phone} · {partner.storeName || "Store pending"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {partner.lastFixAt
                            ? `Last seen ${new Date(partner.lastFixAt).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`
                            : "No GPS yet"}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 border-t pt-2">
                      <RecordStat label="Today km" value={partner.today.distanceKm.toFixed(1)} />
                      <RecordStat label="Fuel" value={`${partner.today.fuelLitres.toFixed(2)} L`} />
                      <RecordStat label="Cost" value={rupees(partner.today.fuelCost)} />
                      <RecordStat label="Pickups" value={String(partner.today.pickupsCompleted)} />
                    </div>
                    {active ? (
                      <div className="space-y-2 bg-muted/40 p-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Lifetime</p>
                        <div className="grid grid-cols-4 gap-2">
                          <RecordStat label="Km" value={partner.lifetime.distanceKm.toFixed(1)} />
                          <RecordStat label="Fuel" value={`${partner.lifetime.fuelLitres.toFixed(2)} L`} />
                          <RecordStat label="Cost" value={rupees(partner.lifetime.fuelCost)} />
                          <RecordStat label="Pickups" value={String(partner.lifetime.pickupsCompleted)} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          <MapPin className="mr-1 inline h-3 w-3" />
                          {minutesLabel(partner.today.durationMinutes)} on duty today
                          {partner.lastLat != null
                            ? ` · pin ${partner.lastLat.toFixed(4)}, ${partner.lastLng?.toFixed(4)}`
                            : " · location appears after they start duty with GPS on"}
                        </p>
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function RecordStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="truncate text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}
