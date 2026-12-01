import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

export type CourierServiceability = {
  serviceable: boolean;
  city?: string | null;
  state?: string | null;
  hub?: string | null;
  destination?: string | null;
  message: string;
};

export function useDelhiveryServiceability(pincode: string, payment: "prepaid" | "cod") {
  const pin = pincode.replace(/\D/g, "").slice(0, 6);
  return useQuery({
    queryKey: ["/api/integrations/delhivery/serviceability", pin, payment],
    queryFn: async () => {
      const params = new URLSearchParams({ pincode: pin, payment });
      const res = await apiRequest("GET", `/api/integrations/delhivery/serviceability?${params}`);
      return (await res.json()) as CourierServiceability;
    },
    enabled: pin.length === 6,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useWorldFirstServiceability(input: {
  country: string;
  pincode: string;
}) {
  const country = input.country.trim();
  const pincode = input.pincode.trim();
  return useQuery({
    queryKey: ["/api/integrations/world-first/serviceability", "v2", country, pincode],
    queryFn: async () => {
      const params = new URLSearchParams({ country });
      if (pincode) params.set("pincode", pincode);
      const res = await apiRequest("GET", `/api/integrations/world-first/serviceability?${params}`);
      return (await res.json()) as CourierServiceability;
    },
    enabled: country.length >= 2 && (!pincode || pincode.replace(/\s/g, "").length >= 3),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function usePostalLookup(country: string, pincode: string) {
  const cc = country.trim() || "IN";
  const pin = pincode.trim();
  const india = cc.toUpperCase() === "IN" || /^india$/i.test(cc);
  const ready = india
    ? pin.replace(/\D/g, "").length === 6
    : pin.replace(/\s/g, "").length >= 3;
  return useQuery({
    queryKey: ["/api/geocode/search", cc, pin],
    queryFn: async () => {
      const params = new URLSearchParams({
        q: india ? pin.replace(/\D/g, "").slice(0, 6) : pin,
        country: india ? "IN" : cc,
      });
      const res = await apiRequest("GET", `/api/geocode/search?${params}`);
      const rows = (await res.json()) as Array<{ city?: string; state?: string; pincode?: string }>;
      return rows[0] || null;
    },
    enabled: ready,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function CourierServiceabilityStatus({
  loading,
  status,
  idleLabel,
}: {
  loading?: boolean;
  status?: CourierServiceability | null;
  idleLabel?: string;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Checking if this address is serviceable…
      </p>
    );
  }
  if (!status) {
    return idleLabel ? <p className="text-xs text-muted-foreground">{idleLabel}</p> : null;
  }
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        status.serviceable
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-red-200 bg-red-50 text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200",
      )}
      data-testid="serviceability-status"
    >
      {status.serviceable ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <p>
        <span className="font-medium">{status.serviceable ? "Serviceable" : "Not serviceable"}</span>
        {status.message ? ` · ${status.message}` : ""}
      </p>
    </div>
  );
}

export function extractIndianPincode(text: string): string | null {
  const match = text.match(/\b(\d{6})\b/);
  return match?.[1] ?? null;
}
