import { HUB_TABS_LIST, PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bike, Fuel, MapPinned, Users } from "lucide-react";
import type { PickupPartner } from "@shared/schema";
import { PickupFuelDesk } from "@/components/settings/PickupFuelDesk";
import { PickupLiveDesk } from "@/components/settings/PickupLiveDesk";
import { PickupPartners } from "@/components/settings/PickupPartners";
import { StaffManagement } from "@/components/settings/StaffManagement";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { XGOO_MODULES } from "@/components/marketing/site-info";

export default function StaffPage() {
  const [, setLocation] = useLocation();
  const { canManageHubStaff, isCommandWorkspace, isLoading } = useStaffAccess();
  const [tab, setTab] = useState("staff");

  // Same query (and cache entry) PickupPartners uses, only to show the pending count on the tab.
  const { data: partners = [] } = useQuery<PickupPartner[]>({
    queryKey: ["/api/pickup-partners"],
    enabled: canManageHubStaff,
    refetchInterval: 8000,
  });
  const pendingCount = partners.filter((partner) => partner.status === "pending").length;

  useEffect(() => {
    if (!isLoading && !canManageHubStaff) setLocation("/dashboard");
  }, [canManageHubStaff, isLoading, setLocation]);

  if (isLoading || !canManageHubStaff) return null;

  return (
    <PageShell>
      <PageHeader
        title="Staff & pickup"
        description={isCommandWorkspace
            ? `Manage staff and ${XGOO_MODULES.pickup.name} partners across every ${XGOO_MODULES.hub.name} store.`
            : `Manage this store's staff, ${XGOO_MODULES.pickup.name} partners, live pickups and fuel.`}
      />
      <Tabs value={tab} onValueChange={setTab} className="space-y-5">
        <TabsList className={HUB_TABS_LIST}>
          <TabsTrigger value="staff" className="gap-2">
            <Users className="h-4 w-4" />
            Staff
          </TabsTrigger>
          <TabsTrigger value="partners" className="gap-2">
            <Bike className="h-4 w-4" />
            Pickup partners
            {pendingCount > 0 ? (
              <span className="ml-0.5 bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                {pendingCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="live" className="gap-2">
            <MapPinned className="h-4 w-4" />
            Live tracking
          </TabsTrigger>
          <TabsTrigger value="fuel" className="gap-2">
            <Fuel className="h-4 w-4" />
            Fuel
          </TabsTrigger>
        </TabsList>
        <TabsContent value="staff" className="mt-0">
          <StaffManagement />
        </TabsContent>
        <TabsContent value="partners" className="mt-0">
          <PickupPartners />
        </TabsContent>
        <TabsContent value="live" className="mt-0">
          <PickupLiveDesk />
        </TabsContent>
        <TabsContent value="fuel" className="mt-0">
          <PickupFuelDesk />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
