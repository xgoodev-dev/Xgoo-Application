import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { History } from "lucide-react";
import type { HubActivity } from "@shared/hub-staff";
import { PageSection } from "@/components/layout/hub-page";

/** "Who did what" on one record (shipment, invoice…), from the Hub activity log. */
export function RecordActivity({ entityId, title = "Who did what" }: { entityId: string; title?: string }) {
  const { data, isLoading, isError } = useQuery<HubActivity[]>({
    queryKey: [`/api/hub-staff/activity?entityId=${encodeURIComponent(entityId)}&limit=50`],
    enabled: Boolean(entityId),
  });
  if (isError) return null;
  return (
    <PageSection
      title={
        <span className="inline-flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          {title}
        </span>
      }
      description="Changes made by staff, pickup partners and Command, newest first."
    >
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">No recorded changes yet.</p>
      ) : (
        <ol className="space-y-2">
          {data.map((row) => (
            <li key={row.id} className="flex items-start gap-3 text-sm">
              <span className="w-28 shrink-0 tabular-nums text-xs text-muted-foreground">
                {row.createdAt ? format(new Date(row.createdAt), "d MMM, h:mm a") : ""}
              </span>
              <span className="min-w-0">
                <span className="font-medium">{row.actorName}</span>{" "}
                <span className="text-muted-foreground">{row.summary}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </PageSection>
  );
}
