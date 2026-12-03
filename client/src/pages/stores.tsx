import { PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { BranchManagement } from "@/components/branches/BranchManagement";
import { CommandStoreOverview } from "@/components/command/CommandStoreOverview";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { XGOO_MODULES } from "@/components/marketing/site-info";

export default function StoresPage() {
  const [, setLocation] = useLocation();
  const { isCommandWorkspace, isLoading } = useStaffAccess();

  useEffect(() => {
    if (!isLoading && !isCommandWorkspace) setLocation("/dashboard");
  }, [isLoading, isCommandWorkspace, setLocation]);

  if (isLoading || !isCommandWorkspace) return null;

  return (
    <PageShell>
      <PageHeader
        title={<>{XGOO_MODULES.command.name} stores</>}
        description={<>Control every {XGOO_MODULES.hub.name} location, service range, and store access.</>}
      />
      <CommandStoreOverview />
      <BranchManagement />
    </PageShell>
  );
}
