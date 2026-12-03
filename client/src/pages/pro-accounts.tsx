import { PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { CommandProAccounts } from "@/components/command/CommandProAccounts";
import { useStaffAccess } from "@/hooks/use-staff-access";
import { XGOO_MODULES } from "@/components/marketing/site-info";

export default function ProAccountsPage() {
  const [, setLocation] = useLocation();
  const { isCommandWorkspace, isLoading } = useStaffAccess();

  useEffect(() => {
    if (!isLoading && !isCommandWorkspace) setLocation("/dashboard");
  }, [isLoading, isCommandWorkspace, setLocation]);

  if (isLoading || !isCommandWorkspace) return null;

  return (
    <PageShell>
      <PageHeader
        title={<>{XGOO_MODULES.pro.name} accounts</>}
        description={<>See active {XGOO_MODULES.pro.name} stores and the bookings they create. Review new applications before a store can go live.</>}
      />
      <CommandProAccounts />
    </PageShell>
  );
}
