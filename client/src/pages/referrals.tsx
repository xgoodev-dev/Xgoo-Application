import { PageHeader, PageShell } from "@/components/layout/hub-page";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { CommandReferrals } from "@/components/command/CommandReferrals";
import { useStaffAccess } from "@/hooks/use-staff-access";

export default function ReferralsPage() {
  const [, setLocation] = useLocation();
  const { isCommandWorkspace, isLoading } = useStaffAccess();

  useEffect(() => {
    if (!isLoading && !isCommandWorkspace) setLocation("/dashboard");
  }, [isLoading, isCommandWorkspace, setLocation]);

  if (isLoading || !isCommandWorkspace) return null;

  return (
    <PageShell>
      <PageHeader
        title={<>Referral program</>}
        description={<>Domestic referrals earn 10% of the total bill. International referrals earn ₹300 each. Review partners and mark bank payouts after the bill is paid.</>}
      />
      <CommandReferrals />
    </PageShell>
  );
}
