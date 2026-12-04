import { useLocation } from "wouter";
import { ChevronDown, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOperatingStore } from "@/hooks/use-operating-store";
import { XGOO_MODULES } from "@/components/marketing/site-info";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BranchWithServiceAreas, Office } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";

function storeLabel(branch?: BranchWithServiceAreas | null, office?: Office | null) {
  if (!branch) return "Store not assigned";
  const place = [branch.address, branch.city, branch.pincode].filter(Boolean).join(", ");
  return [branch.name, place].filter(Boolean).join(" · ") || office?.name || "Store not assigned";
}

export function StoreLocationChip({ className }: { className?: string }) {
  const [, setLocation] = useLocation();
  const { isCommandWorkspace, store, stores, setStoreId } = useOperatingStore();
  const { data: office } = useQuery<Office>({ queryKey: ["/api/office"] });

  if (isCommandWorkspace) {
    return (
      <Select value={store?.id || ""} onValueChange={setStoreId}>
        <SelectTrigger
          title="Operate this Hub store from Command"
          aria-label="Command store"
          data-testid="header-store-location"
          className={cn(
            "h-10 max-w-[min(16rem,40vw)] min-w-0 gap-2 rounded-lg border-border bg-card px-3 text-sm text-foreground hover:border-primary/50 focus:ring-0",
            className,
          )}
        >
          <MapPin className="h-4 w-4 shrink-0 text-primary" />
          <SelectValue placeholder={`${XGOO_MODULES.command.name} store`}>
            <span className="min-w-0 truncate font-medium" title={store ? storeLabel(store, office) : undefined}>
              {store ? store.name : `${XGOO_MODULES.command.name} · Select store`}
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          {stores.map((row) => (
            <SelectItem key={row.id} value={row.id}>
              {row.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  const text = storeLabel(store, office);
  const shortText = store?.name || office?.name || "Store not assigned";

  return (
    <button
      type="button"
      onClick={() => setLocation("/hub-settings")}
      title={`${text} — set in Settings`}
      aria-label={text}
      data-testid="header-store-location"
      className={cn(
        "inline-flex h-10 max-w-[min(16rem,40vw)] min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-left text-sm text-foreground hover:border-primary/50",
        className,
      )}
    >
      <MapPin className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate font-medium">{shortText}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
