import { HUB_TABS_LIST, PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Activity, BarChart3, CalendarDays, ListChecks, Bike, Fuel, KeyRound, MapPinned, UserCog, Users } from "lucide-react";
import type { BranchWithServiceAreas, PickupPartner } from "@shared/schema";
import { PickupFuelDesk } from "@/components/settings/PickupFuelDesk";
import { PickupLiveDesk } from "@/components/settings/PickupLiveDesk";
import { PickupPartners } from "@/components/settings/PickupPartners";
import { StaffManagement } from "@/components/settings/StaffManagement";
import { StaffProfiles } from "@/components/staff/StaffProfiles";
import { StaffActivity } from "@/components/staff/StaffActivity";
import { StaffPerformance } from "@/components/staff/StaffPerformance";
import { StaffAttendanceAdmin, StaffTasksAdmin } from "@/components/staff/StaffWorkAdmin";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { useHubStaff } from "@/hooks/use-hub-staff";
import { XGOO_MODULES } from "@/components/marketing/site-info";

type TabKey = "team" | "performance" | "tasks" | "attendance" | "activity" | "logins" | "partners" | "live" | "fuel";

export default function StaffPage() {
  const [, setLocation] = useLocation();
  const { canManageHubStaff, isCommandWorkspace, isSuperAdmin, isLoading } = useStaffAccess();
  const hubStaff = useHubStaff();

  // With staff profiles on, the signed-in profile's role decides; otherwise the Hub login's role.
  const usingProfiles = Boolean(hubStaff.active);
  const canStaff = isSuperAdmin || (usingProfiles ? hubStaff.can("staff") : canManageHubStaff);
  const canPickups = isSuperAdmin || (usingProfiles ? hubStaff.can("pickups") : canManageHubStaff);
  const canLogins = isSuperAdmin || (canManageHubStaff && (!usingProfiles || hubStaff.can("staff")));
  const allowed = canStaff || canPickups;

  const tabs = useMemo(() => {
    const list: Array<{ key: TabKey; label: string; icon: typeof Users }> = [];
    if (canStaff) {
      list.push(
        { key: "team", label: "Team", icon: Users },
        { key: "tasks", label: "Tasks", icon: ListChecks },
        { key: "attendance", label: "Attendance & leave", icon: CalendarDays },
        { key: "performance", label: "Performance", icon: BarChart3 },
        { key: "activity", label: "Activity", icon: Activity },
      );
    }
    if (canLogins) list.push({ key: "logins", label: "Hub logins", icon: KeyRound });
    if (canPickups) {
      list.push(
        { key: "partners", label: "Pickup partners", icon: Bike },
        { key: "live", label: "Live tracking", icon: MapPinned },
        { key: "fuel", label: "Fuel", icon: Fuel },
      );
    }
    return list;
  }, [canLogins, canPickups, canStaff]);

  const [tab, setTab] = useState<TabKey>("team");
  const [actorFilter, setActorFilter] = useState<string | null>(null);
  useEffect(() => {
    if (tabs.length && !tabs.some((t) => t.key === tab)) setTab(tabs[0].key);
  }, [tab, tabs]);

  // Command picks which store's team to look at; Hub logins always see their own store.
  const { data: branches = [] } = useQuery<BranchWithServiceAreas[]>({
    queryKey: ["/api/branches"],
    enabled: isSuperAdmin,
  });
  const [commandStoreId, setCommandStoreId] = useState<string | null>(null);
  useEffect(() => {
    if (isSuperAdmin && !commandStoreId && branches.length) {
      setCommandStoreId((branches.find((b) => b.isPrimary) || branches[0]).id);
    }
  }, [branches, commandStoreId, isSuperAdmin]);
  const storeId = isSuperAdmin ? commandStoreId : null;

  const { data: partners = [] } = useQuery<PickupPartner[]>({
    queryKey: ["/api/pickup-partners"],
    enabled: canPickups,
    refetchInterval: 8000,
  });
  const pendingCount = partners.filter((partner) => partner.status === "pending").length;

  useEffect(() => {
    if (!isLoading && !hubStaff.isLoading && !allowed) setLocation("/dashboard");
  }, [allowed, hubStaff.isLoading, isLoading, setLocation]);

  if (isLoading || hubStaff.isLoading || !allowed) return null;

  const storePicker =
    isSuperAdmin && (tab === "team" || tab === "activity" || tab === "performance" || tab === "tasks" || tab === "attendance") && branches.length > 0 ? (
      <Select value={commandStoreId || undefined} onValueChange={setCommandStoreId}>
        <SelectTrigger className="w-full sm:w-56" aria-label="Store">
          <SelectValue placeholder="Choose store" />
        </SelectTrigger>
        <SelectContent>
          {branches.map((branch) => (
            <SelectItem key={branch.id} value={branch.id}>
              {branch.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null;

  const needsStore = isSuperAdmin && !storeId;

  return (
    <PageShell>
      <PageHeader
        title="Staff & pickup"
        icon={UserCog}
        description={
          isCommandWorkspace
            ? `Roles, PINs and activity for every ${XGOO_MODULES.hub.name} store, plus ${XGOO_MODULES.pickup.name} partners.`
            : `Who works here, what each person can do, what they did — and your ${XGOO_MODULES.pickup.name} partners.`
        }
        actions={storePicker}
      />
      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)} className="space-y-5">
        <TabsList className={HUB_TABS_LIST}>
          {tabs.map(({ key, label, icon: Icon }) => (
            <TabsTrigger key={key} value={key} className="gap-2" data-testid={`tab-staff-${key}`}>
              <Icon className="h-4 w-4" />
              {label}
              {key === "partners" && pendingCount > 0 ? (
                <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                  {pendingCount}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {canStaff ? (
          <>
            <TabsContent value="tasks" className="mt-0">
              {needsStore ? null : <StaffTasksAdmin key={storeId || "own"} storeId={storeId} />}
            </TabsContent>
            <TabsContent value="attendance" className="mt-0">
              {needsStore ? null : <StaffAttendanceAdmin key={storeId || "own"} storeId={storeId} />}
            </TabsContent>
            <TabsContent value="performance" className="mt-0">
              {needsStore ? null : <StaffPerformance key={storeId || "own"} storeId={storeId} />}
            </TabsContent>
            <TabsContent value="team" className="mt-0">
              {needsStore ? null : (
                <StaffProfiles
                  key={storeId || "own"}
                  storeId={storeId}
                  onViewActivity={(profileId) => {
                    setActorFilter(`staff:${profileId}`);
                    setTab("activity");
                  }}
                />
              )}
            </TabsContent>
            <TabsContent value="activity" className="mt-0">
              {needsStore ? null : (
                <StaffActivity
                  key={storeId || "own"}
                  storeId={storeId}
                  actorFilter={actorFilter}
                  onActorFilter={setActorFilter}
                />
              )}
            </TabsContent>
          </>
        ) : null}
        {canLogins ? (
          <TabsContent value="logins" className="mt-0">
            <StaffManagement />
          </TabsContent>
        ) : null}
        {canPickups ? (
          <>
            <TabsContent value="partners" className="mt-0">
              <PickupPartners />
            </TabsContent>
            <TabsContent value="live" className="mt-0">
              <PickupLiveDesk />
            </TabsContent>
            <TabsContent value="fuel" className="mt-0">
              <PickupFuelDesk />
            </TabsContent>
          </>
        ) : null}
      </Tabs>
    </PageShell>
  );
}
