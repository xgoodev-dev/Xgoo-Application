import type { UseFormReturn } from "react-hook-form";
import { FileText, Package, Pill } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HubBookingFormData } from "@/components/bookings/hub-booking-schema";

export const CONTENT_CATEGORIES = [
  { value: "general", label: "General", hint: "Boxes, parcels, goods", icon: Package },
  { value: "document", label: "Documents", hint: "Papers, envelopes", icon: FileText },
  { value: "medicine", label: "Medicine", hint: "Medical shipment", icon: Pill },
] as const;

export type ContentCategory = (typeof CONTENT_CATEGORIES)[number]["value"];

/** Marks what is inside the shipment, so medicine / medical shipments can be tracked separately. */
export function ContentCategoryField({ form }: { form: UseFormReturn<HubBookingFormData> }) {
  const value = form.watch("contentCategory") || "general";
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
      data-testid="field-content-category"
    >
      <div className="shrink-0">
        <p className="text-sm font-semibold text-foreground">Shipment contents</p>
        <p className="text-xs text-muted-foreground">Mark medicine so medical shipments are tracked.</p>
      </div>
      <div role="radiogroup" aria-label="Shipment contents" className="grid flex-1 grid-cols-3 gap-2">
        {CONTENT_CATEGORIES.map((option) => {
          const selected = value === option.value;
          const Icon = option.icon;
          const medicine = option.value === "medicine";
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => form.setValue("contentCategory", option.value, { shouldDirty: true })}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                selected
                  ? medicine
                    ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
                    : "border-primary bg-orange-50 text-primary dark:bg-orange-500/15"
                  : "border-border hover:bg-muted/50",
              )}
              data-testid={`button-content-${option.value}`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block font-medium">{option.label}</span>
                <span className="hidden text-[11px] text-muted-foreground sm:block">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
