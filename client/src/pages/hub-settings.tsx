import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { EmptyState, LoadingState, PageHeader, PageSection, PageShell } from "@/components/layout/hub-page";
import { HubCounterQrCard } from "@/components/hubs/HubCounterQrCard";
import { HubBotAssistantCard } from "@/components/hubs/HubBotAssistantCard";
import { HubServiceAreaSettings } from "@/components/hubs/HubServiceAreaSettings";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import type { Office } from "@shared/schema";

export default function HubSettingsPage() {
  const { isCommandWorkspace, store: hub, isLoading } = useOperatingStore();
  const { data: office } = useQuery<Office>({
    queryKey: ["/api/office"],
  });

  return (
    <PageShell width="narrow">
      <PageHeader
        title={isCommandWorkspace ? `${XGOO_MODULES.command.name} store settings` : `${XGOO_MODULES.hub.name} settings`}
        description={
          isCommandWorkspace
            ? `Operate this ${XGOO_MODULES.hub.name} store the same way the store team does — location, range, counter QR, and Bot Assistant. Pick the store in the header.`
            : `Set this Hub’s map location, kilometre range, and the counter QR customers scan to book From and To.`
        }
      />
      {isLoading ? (
        <LoadingState label="Loading Hub location…" />
      ) : hub ? (
        <>
          <HubCounterQrCard
            officeSlug={office?.publicSlug}
            branchId={hub.id}
            hubName={hub.name}
          />
          <HubBotAssistantCard
            officeSlug={office?.publicSlug}
            branchId={hub.id}
            hubName={hub.name}
          />
          <HubServiceAreaSettings branch={hub} />
        </>
      ) : (
        <PageSection>
          <EmptyState icon={MapPin} title="No Hub location is set up yet" compact />
        </PageSection>
      )}
    </PageShell>
  );
}
