import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, Check, Copy, ExternalLink, Store } from "lucide-react";
import { EmptyState, LoadingState, PageHeader, PageSection, PageShell } from "@/components/layout/hub-page";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import { kioskUrl } from "@/features/kiosk/KioskApp";
import type { Office } from "@shared/schema";

const PIN_KEY = "xgoo_kiosk_staff_pin";

export default function BotAssistantPage() {
  const { isCommandWorkspace, store: hub, isLoading } = useOperatingStore();
  const { data: office } = useQuery<Office>({
    queryKey: ["/api/office"],
  });
  const [pin, setPin] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setPin(localStorage.getItem(PIN_KEY) || "");
  }, []);

  const url = useMemo(() => {
    if (typeof window === "undefined" || !office?.publicSlug || !hub?.id) return "";
    return kioskUrl(window.location.origin, office.publicSlug, hub.id);
  }, [office?.publicSlug, hub?.id]);

  const openKiosk = () => {
    if (!url) return;
    const from = isCommandWorkspace ? "command" : "hub";
    window.location.href = `${url}${url.includes("?") ? "&" : "?"}from=${from}`;
  };

  return (
    <PageShell width="narrow">
      <PageHeader
        icon={Bot}
        title="XGoo Bot Assistant"
        description={
          <>
            Walk-in receptionist for this {XGOO_MODULES.hub.name} store. Open it on the counter tablet
            {isCommandWorkspace ? ". Pick the store in the header." : "."}
          </>
        }
      />
      {isLoading ? (
        <LoadingState />
      ) : !office?.publicSlug ? (
        <PageSection>
          <EmptyState
            compact
            icon={Store}
            title="Finish Hub setup first"
            description="Set the store slug before opening Bot Assistant."
          />
        </PageSection>
      ) : !hub ? (
        <PageSection>
          <EmptyState compact icon={Store} title="Select a store in the header first" />
        </PageSection>
      ) : (
        <>
          <PageSection
            title={
              <span className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-primary" />
                {hub.name}
              </span>
            }
            description="Bound to this store. Customers cannot switch stores."
            contentClassName="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="bot-assistant-url">Kiosk link</Label>
              <div className="flex gap-2">
                <Input id="bot-assistant-url" readOnly value={url} className="min-w-0 flex-1 font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  aria-label="Copy kiosk link"
                  onClick={async () => {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span className="ml-2 hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
                </Button>
              </div>
            </div>
            <Button type="button" onClick={openKiosk} className="w-full sm:w-auto" data-testid="button-open-kiosk">
              <ExternalLink className="mr-2 h-4 w-4" />
              Open on this tablet
            </Button>
          </PageSection>

          <PageSection
            title="Staff PIN for this tablet"
            description="Device-local PIN only. Production stores should still use Hub login to exit kiosk."
          >
            <div className="flex flex-col gap-2 sm:max-w-md sm:flex-row">
              <Input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Set a PIN"
                aria-label="Staff PIN"
                className="sm:flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  localStorage.setItem(PIN_KEY, pin.trim());
                  setSaved(true);
                  window.setTimeout(() => setSaved(false), 2000);
                }}
              >
                {saved ? "Saved on this device" : "Save PIN"}
              </Button>
            </div>
          </PageSection>
        </>
      )}
    </PageShell>
  );
}
