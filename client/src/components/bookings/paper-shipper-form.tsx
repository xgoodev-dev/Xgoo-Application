import type { UseFormReturn } from "react-hook-form";
import { Boxes, Camera, ClipboardList, Loader2, Printer } from "lucide-react";
import { PackagePhotoCapture } from "@/components/bookings/PackagePhotoCapture";
import { HubBookingPartySection } from "@/components/bookings/hub-booking-party-section";
import type { HubBookingFormData } from "@/components/bookings/hub-booking-schema";
import { Button } from "@/components/ui/button";
import { BookingSection, bookingSectionClass } from "@/components/bookings/booking-ui";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Customer } from "@shared/schema";
import { HubBookingScopeToggle } from "@/components/bookings/hub-booking-fields";
import { HUB_DESTINATION_COUNTRIES, type HubShipmentScope } from "@shared/hub-booking";

export function PaperShipperBookingForm({
  form,
  partnerName,
  tirupati,
  allowInternational,
  photos,
  onPhotosChange,
  chargedAmount,
  submitting,
  customers,
  onCustomerSelect,
  onPrintAft,
  printingLabel,
  senderAi,
  receiverAi,
}: {
  form: UseFormReturn<HubBookingFormData>;
  partnerName: string;
  tirupati?: boolean;
  /** Custom carriers / aggregators can ship domestic or international. */
  allowInternational?: boolean;
  photos: string[];
  onPhotosChange: (photos: string[]) => void;
  chargedAmount: string;
  submitting?: boolean;
  customers?: Customer[];
  onCustomerSelect: (customer: Customer, party: "sender" | "receiver") => void;
  onPrintAft: () => void | Promise<void>;
  printingLabel?: boolean;
  senderAi: {
    text: string;
    onText: (value: string) => void;
    onFill: () => void;
    onVoice: () => void;
    loading?: boolean;
    recording?: boolean;
  };
  receiverAi: {
    text: string;
    onText: (value: string) => void;
    onFill: () => void;
    onVoice: () => void;
    loading?: boolean;
    recording?: boolean;
  };
}) {
  const watchedScope = form.watch("shipmentType");
  const scope: HubShipmentScope = allowInternational && watchedScope === "international" ? "international" : "domestic";
  const setScope = (next: HubShipmentScope) => {
    form.setValue("shipmentType", next, { shouldValidate: true });
    form.setValue("senderCountry", form.getValues("senderCountry") || "India");
    if (next === "domestic") {
      form.setValue("receiverCountry", "India");
      form.setValue("destinationCountry", "");
    } else if (form.getValues("receiverCountry") === "India") {
      form.setValue("receiverCountry", "");
    }
  };
  return (
    <div className="space-y-4">
      {allowInternational ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Shipment type</p>
            <p className="text-xs text-muted-foreground">Recorded so you can track domestic and international bookings on {partnerName}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <HubBookingScopeToggle value={scope} onChange={setScope} />
            {scope === "international" ? (
              <FormField
                control={form.control}
                name="destinationCountry"
                render={({ field }) => (
                  <FormItem className="w-48 space-y-1">
                    <FormControl>
                      <Input
                        {...field}
                        list="paper-destination-countries"
                        placeholder="Destination country *"
                        onChange={(event) => {
                          field.onChange(event);
                          form.setValue("receiverCountry", event.target.value, { shouldDirty: true });
                        }}
                        data-testid="input-paper-destination-country"
                      />
                    </FormControl>
                    <datalist id="paper-destination-countries">
                      {HUB_DESTINATION_COUNTRIES.filter((country) => country !== "India").map((country) => (
                        <option key={country} value={country} />
                      ))}
                    </datalist>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <HubBookingPartySection
          form={form}
          party="sender"
          scope={scope}
          compact
          customers={customers}
          onCustomerSelect={onCustomerSelect}
          aiText={senderAi.text}
          onAiText={senderAi.onText}
          onAiFill={senderAi.onFill}
          onVoice={senderAi.onVoice}
          aiLoading={senderAi.loading}
          recording={senderAi.recording}
          title="From (Consigner)"
          hint="Pickup from Go, Pro, or the store QR."
        />
        <HubBookingPartySection
          form={form}
          party="receiver"
          scope={scope}
          compact
          customers={customers}
          onCustomerSelect={onCustomerSelect}
          aiText={receiverAi.text}
          onAiText={receiverAi.onText}
          onAiFill={receiverAi.onFill}
          onVoice={receiverAi.onVoice}
          aiLoading={receiverAi.loading}
          recording={receiverAi.recording}
          title="To (Consignee)"
          hint="Delivery details for the parcel label."
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <BookingSection icon={Boxes} title="Product & Package Details" subtitle="Item, value, weight and service.">
          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="contentDescription"
              render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel>Item description *</FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={2} placeholder="What is inside the parcel" data-testid="input-paper-items" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="declaredValue"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Item value *</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" placeholder="Declared value" data-testid="input-paper-item-value" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="weight"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Weight (kg) *</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" step="0.01" placeholder="0.50" data-testid="input-paper-weight" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="numberOfPieces"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Pieces</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" min={1} data-testid="input-paper-pieces" />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="serviceType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Service</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger data-testid="select-paper-service">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="surface">Surface</SelectItem>
                      <SelectItem value="air">Air</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
          </div>
        </BookingSection>

        <BookingSection icon={Camera} title={`Parcel Photos${tirupati ? "" : " *"}`} subtitle="Invoice copy and goods photo.">
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {tirupati
                ? "Optional photos kept on the XGoo booking."
                : `Invoice copy and goods photo for ${partnerName}.`}
            </p>
            <PackagePhotoCapture compact photos={photos} onChange={onPhotosChange} />
          </div>
        </BookingSection>

        <section className={cn(bookingSectionClass, "lg:sticky lg:top-4")}>
          <div className="flex items-center gap-2.5 border-b border-orange-100 bg-orange-50/70 px-4 py-3.5 dark:border-orange-500/20 dark:bg-orange-500/10">
            <ClipboardList className="h-5 w-5 text-primary" />
            <h3 className="text-base font-bold text-foreground">Shipper &amp; Charge</h3>
          </div>
          <div className="space-y-3 p-4">
            <FormField
              control={form.control}
              name="awbNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{allowInternational ? `${partnerName} AWB / tracking no. *` : "Shipper AWB *"}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={allowInternational ? `AWB from ${partnerName}` : "Printed AWB"}
                      data-testid="input-paper-awb"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="manualAmount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Without tax *</FormLabel>
                    <FormControl>
                      <Input {...field} type="number" placeholder="0.00" data-testid="input-paper-amount-ex-tax" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="gstAmount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tax (GST)</FormLabel>
                    <FormControl>
                      <Input {...field} type="number" placeholder="0.00" data-testid="input-paper-gst" />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
            <div className="rounded-lg bg-orange-50/80 px-4 py-3 dark:bg-orange-500/10">
              <p className="text-sm text-muted-foreground">Amount with tax</p>
              <p className="text-2xl font-bold tabular-nums text-primary">₹{chargedAmount}</p>
            </div>
            <FormField
              control={form.control}
              name="paymentMode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger data-testid="select-paper-payment">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="upi">QR</SelectItem>
                      <SelectItem value="bank_transfer">Online</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
            <div className="flex flex-col gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => void onPrintAft()}
                disabled={printingLabel}
                data-testid="button-print-aft"
              >
                {printingLabel ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
                Print label
              </Button>
              <Button type="submit" disabled={submitting} className="h-12 text-base font-semibold" data-testid="button-create-booking">
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {tirupati ? "Saving..." : `Updating ${partnerName}...`}
                  </>
                ) : (
                  "Book Shipment"
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                {tirupati
                  ? "Saves this booking in XGoo only."
                  : `Saves in XGoo and updates the ${partnerName} portal.`}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
