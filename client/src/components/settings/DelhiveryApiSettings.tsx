import { useQuery, useMutation } from "@tanstack/react-query";
import { Truck, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { CourierPartner } from "@shared/schema";
import { isDelhiveryPartner } from "@shared/delhivery";

type DelhiveryClientRow = {
  id: string;
  name: string;
  mode: "c2c" | "b2b";
  serviceType: string;
  hqClientId: string;
};

type DelhiveryStatus = {
  configured: boolean;
  baseUrl: string | null;
  pickupLocation: string | null;
  clientName: string | null;
  skipPickup: boolean;
  environment: "production" | "staging" | string;
  mcpConfigured?: boolean;
  b2bConfigured?: boolean;
  b2bBaseUrl?: string | null;
  clients?: DelhiveryClientRow[];
};

type DelhiveryPickupLocation = {
  name: string;
  address: string;
  phone: string;
  pin: string;
  status: string;
};

type DelhiveryPickupLocationsResponse = {
  locations: DelhiveryPickupLocation[];
  source: "mcp" | "env";
  message?: string;
};

export function DelhiveryApiSettings() {
  const { toast } = useToast();
  const { data: status, isLoading } = useQuery<DelhiveryStatus>({
    queryKey: ["/api/integrations/delhivery/status"],
  });
  const { data: pickupCatalog } = useQuery<DelhiveryPickupLocationsResponse>({
    queryKey: ["/api/integrations/delhivery/pickup-locations"],
  });
  const { data: partners } = useQuery<CourierPartner[]>({
    queryKey: ["/api/partners"],
  });
  const delhiveryPartner = partners?.find((partner) => isDelhiveryPartner(partner.code, partner.name));

  const testMutation = useMutation({
    mutationFn: async (partnerId: string) => {
      const res = await apiRequest("POST", `/api/partners/${partnerId}/test-connection`);
      return res.json() as Promise<{ ok: boolean; message: string }>;
    },
    onSuccess: (result) => {
      toast({
        title: result.ok ? "Delhivery connected" : "Delhivery connection failed",
        description: result.message,
        variant: result.ok ? "default" : "destructive",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Could not test Delhivery", description: error.message, variant: "destructive" });
    },
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Truck className="h-5 w-5" />
              Delhivery booking API
            </CardTitle>
            <CardDescription>
              Book Domestic C2C with the Express API token, and B2B Surface with a separate B2B API
              token. Pickup warehouses load from Delhivery One MCP.
            </CardDescription>
          </div>
          {status ? (
            <div className="flex flex-wrap gap-2">
              <Badge variant={status.configured ? "secondary" : "outline"}>
                C2C {status.configured ? "ready" : "missing"}
              </Badge>
              <Badge variant={status.b2bConfigured ? "secondary" : "outline"}>
                B2B {status.b2bConfigured ? "ready" : "missing"}
              </Badge>
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : status?.configured ? (
          <div className="flex gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-green-900 dark:border-green-900/40 dark:bg-green-950/30 dark:text-green-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              C2C Express token is in <code className="text-xs">.env</code> ({status.environment}
              {status.clientName ? `, client ${status.clientName}` : ""}). B2B Surface is{" "}
              {status.b2bConfigured ? "configured" : "not configured yet"}.
              {status.pickupLocation ? ` Default warehouse ${status.pickupLocation}.` : ""}
            </p>
          </div>
        ) : (
          <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Add the C2C API token and registered warehouse name to <code className="text-xs">.env</code>,
              then restart <code className="text-xs">npm run dev</code>.
            </p>
          </div>
        )}

        {status?.clients?.length ? (
          <div className="rounded-md border bg-muted/30 p-3">
            <p className="mb-2 text-sm font-medium">Delhivery One clients</p>
            <ul className="space-y-1 text-sm">
              {status.clients.map((row) => (
                <li key={row.id}>
                  <span className="font-medium">{row.mode === "b2b" ? "B2B Surface" : "Domestic C2C"}</span>
                  {" — "}
                  {row.name}
                  <span className="text-xs text-muted-foreground"> ({row.serviceType})</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {pickupCatalog?.locations?.length ? (
          <div className="rounded-md border bg-muted/30 p-3">
            <p className="mb-2 text-sm font-medium">
              Pickup locations from Delhivery One ({pickupCatalog.source})
            </p>
            <ul className="space-y-2 text-sm">
              {pickupCatalog.locations.map((row) => (
                <li key={row.name}>
                  <p className="font-medium">{row.name}</p>
                  {row.address ? <p className="text-xs text-muted-foreground">{row.address}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : pickupCatalog?.message ? (
          <p className="text-sm text-amber-800 dark:text-amber-200">{pickupCatalog.message}</p>
        ) : null}

        <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
          <li>
            <strong>C2C:</strong> Delhivery One → Settings → API and MCP Setup → copy the{" "}
            <strong>API token</strong> into <code className="text-xs">DELHIVERY_API_TOKEN</code>.
          </li>
          <li>
            <strong>B2B Surface:</strong> Developer Portal → B2B API → generate/copy token into{" "}
            <code className="text-xs">DELHIVERY_B2B_API_TOKEN</code> (separate from C2C).
          </li>
          <li>
            Match C2C URL to the token: live uses{" "}
            <code className="text-xs">https://track.delhivery.com</code>. Copy the warehouse name
            exactly into <code className="text-xs">DELHIVERY_PICKUP_LOCATION</code>.
          </li>
          <li>
            Put these in server <code className="text-xs">.env</code>, then restart{" "}
            <code className="text-xs">npm run dev</code>:
          </li>
        </ol>
        <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">
{`DELHIVERY_API_TOKEN=paste-c2c-api-token
DELHIVERY_PICKUP_LOCATION=YourWarehouseName
DELHIVERY_CLIENT_NAME=YourRegisteredCompanyName
DELHIVERY_SELLER_GST_TIN=YourGstin
DELHIVERY_HSN_CODE=999799
DELHIVERY_API_BASE_URL=https://track.delhivery.com
DELHIVERY_B2B_API_TOKEN=paste-b2b-api-token
# Optional: DELHIVERY_B2B_API_BASE_URL=https://ltl-clients-api.delhivery.com
# Staging C2C only: https://staging-express.delhivery.com
# DELHIVERY_SKIP_PICKUP=true`}
        </pre>
        <p className="text-muted-foreground">
          On New Booking choose <strong>Domestic C2C</strong> or <strong>B2B Surface</strong>. Partner
          booking method must stay <strong>API</strong>.
        </p>
        {delhiveryPartner ? (
          <Button
            type="button"
            variant="outline"
            disabled={testMutation.isPending}
            onClick={() => testMutation.mutate(delhiveryPartner.id)}
          >
            {testMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Truck className="mr-2 h-4 w-4" />
            )}
            Test Delhivery connection
          </Button>
        ) : (
          <p className="text-muted-foreground">
            Add a courier partner named Delhivery (code DEL) under Partners first.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
