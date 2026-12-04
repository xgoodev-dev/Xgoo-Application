import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HubBookingFormData } from "./hub-booking-schema";

export const BOOKING_WIZARD_STEPS = [
  { id: "shipment", label: "Shipment", hint: "Type and destination" },
  { id: "shipper", label: "Shipper", hint: "Pickup from" },
  { id: "consignee", label: "Consignee", hint: "Deliver to" },
  { id: "package", label: "Package", hint: "Weight and size" },
  { id: "goods", label: "Goods", hint: "Items and HSN" },
  { id: "charge", label: "Charge", hint: "Service and pay" },
] as const;

export type BookingWizardStepId = (typeof BOOKING_WIZARD_STEPS)[number]["id"];

export const BOOKING_WIZARD_STEP_FIELDS: Record<BookingWizardStepId, (keyof HubBookingFormData)[]> = {
  shipment: ["shipmentType", "destinationCountry"],
  shipper: ["senderName", "senderPhone", "senderAddress"],
  consignee: ["receiverName", "receiverPhone", "receiverAddress"],
  package: ["weight"],
  goods: ["products"],
  charge: ["courierPartnerId", "serviceType", "paymentMode", "orderPaymentType", "collectableAmount", "awbNumber"],
};

export function bookingWizardStepIndex(id: BookingWizardStepId): number {
  return BOOKING_WIZARD_STEPS.findIndex((step) => step.id === id);
}

export function BookingWizardStepper({
  current,
  onSelect,
}: {
  current: BookingWizardStepId;
  onSelect: (id: BookingWizardStepId) => void;
}) {
  const currentIndex = bookingWizardStepIndex(current);

  return (
    <nav aria-label="Booking steps" className="overflow-x-auto [scrollbar-width:none]">
      <ol className="flex min-w-max items-center gap-3 py-1 lg:min-w-0">
        {BOOKING_WIZARD_STEPS.map((step, index) => {
          const done = index < currentIndex;
          const active = step.id === current;
          return (
            <li key={step.id} className="flex items-center gap-3 lg:flex-1 lg:last:flex-none">
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                data-testid={`button-booking-step-${step.id}`}
                className="flex shrink-0 items-center gap-2.5 text-left"
              >
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors",
                    active && "border-primary bg-primary text-primary-foreground shadow-sm",
                    done && !active && "border-primary/40 bg-orange-50 text-primary dark:bg-orange-500/15",
                    !done && !active && "border-border bg-card text-foreground/70",
                  )}
                >
                  {done ? <Check className="h-4 w-4" /> : index + 1}
                </span>
                <span className={cn("text-sm font-medium", active ? "text-foreground" : "text-foreground/70")}>
                  {step.label}
                </span>
              </button>
              {index < BOOKING_WIZARD_STEPS.length - 1 ? (
                <span className={cn("h-px w-8 shrink-0 lg:w-auto lg:flex-1", done ? "bg-primary/50" : "bg-border")} />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function BookingWizardFooter({
  current,
  submitting,
  submitLabel,
  submitPendingLabel,
  onBack,
  onNext,
  onCancel,
}: {
  current: BookingWizardStepId;
  submitting?: boolean;
  submitLabel: string;
  submitPendingLabel: string;
  onBack: () => void;
  onNext: () => void;
  onCancel: () => void;
}) {
  const index = bookingWizardStepIndex(current);
  const isFirst = index <= 0;
  const isLast = index >= BOOKING_WIZARD_STEPS.length - 1;

  return (
    <div className="sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-3 backdrop-blur">
      <Button type="button" variant="outline" onClick={isFirst ? onCancel : onBack} data-testid="button-wizard-back">
        {isFirst ? "Cancel" : "Back"}
      </Button>
      {isLast ? (
        <Button type="submit" disabled={submitting} className="h-11 px-6 font-semibold" data-testid="button-create-booking">
          {submitting ? submitPendingLabel : submitLabel}
          {submitting ? null : <ArrowRight className="ml-2 h-4 w-4" />}
        </Button>
      ) : (
        <Button type="button" onClick={onNext} className="h-11 px-6 font-semibold" data-testid="button-wizard-next">
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
