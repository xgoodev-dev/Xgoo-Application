import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookingSectionTitle,
  OrderSummaryCard,
  SummarySubmitButton,
  VolumetricFormulaNote,
  bookingContentClass,
  bookingSectionClass,
  bookingTriggerClass,
  formatKg,
  volumetricKg,
} from "@/components/bookings/booking-ui";
import { useQuery } from "@tanstack/react-query";
import type { UseFormReturn } from "react-hook-form";
import {
  Box,
  Calculator,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
} from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ItemDescriptionLookup } from "./item-description-lookup";
import {
  CourierServiceabilityStatus,
  extractIndianPincode,
  useDelhiveryServiceability,
} from "./courier-serviceability";
import type { HubBookingFormData } from "./hub-booking-schema";
import type { BranchWithServiceAreas, Customer, Office } from "@shared/schema";
import { SavedPartyLookup } from "@/components/bookings/saved-party-lookup";
import { partyPayloadFromForm, upsertSavedParty } from "@/lib/saved-party";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  DELHIVERY_ACCOUNT_B2B,
  DELHIVERY_ACCOUNT_C2C,
  delhiveryAccountLabel,
  parseDelhiveryAccountMode,
} from "@shared/delhivery";

const PACKAGING_TYPES = [
  { value: "cardboard", label: "Cardboard" },
  { value: "flyer", label: "Flyer" },
  { value: "plastic", label: "Plastic" },
  { value: "wooden", label: "Wooden" },
];

type DelhiveryClientRow = {
  id: string;
  serviceType: string;
  hqClientId: string;
  name: string;
  mode: "c2c" | "b2b";
};

export type DelhiveryBoxRow = {
  id: string;
  isPrimary: boolean;
  weight: string;
  length: string;
  width: string;
  height: string;
  numberOfPieces: string;
};

function kgToGm(kg: string) {
  const n = parseFloat(kg);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(Math.round(n * 1000));
}

function gmToKg(gm: string) {
  const n = parseFloat(gm);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(n / 1000);
}

export type DelhiveryPickupLocation = {
  name: string;
  address: string;
  addressLine1: string;
  city: string;
  state: string;
  pin: string;
  phone: string;
  contactPerson: string;
  status: string;
  facilityCode: string | null;
};

type DelhiveryPickupLocationsResponse = {
  locations: DelhiveryPickupLocation[];
  source: "mcp" | "env";
  message?: string;
};

function digitsPhone(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function applyPickupWarehouse(
  form: UseFormReturn<HubBookingFormData>,
  location: DelhiveryPickupLocation,
  sellerName?: string | null,
  fallbackPhone?: string | null,
) {
  form.setValue("pickupLocationName", location.name, { shouldDirty: true });
  if (location.addressLine1 || location.address) {
    form.setValue("senderAddress", location.addressLine1 || location.address, { shouldDirty: true });
  }
  if (location.city) form.setValue("senderCity", location.city, { shouldDirty: true });
  if (location.state) form.setValue("senderState", location.state, { shouldDirty: true });
  if (location.pin) form.setValue("senderPincode", location.pin, { shouldDirty: true });
  const phone = digitsPhone(location.phone) || digitsPhone(fallbackPhone) || digitsPhone(form.getValues("senderPhone"));
  if (phone.length >= 10) {
    form.setValue("senderPhone", phone, { shouldDirty: true });
  }
  form.setValue(
    "senderName",
    sellerName || location.contactPerson || location.name,
    { shouldDirty: true },
  );
}

export function DelhiveryOrderForm({
  form,
  office,
  sellerName,
  delhiveryPickupLocation,
  boxRows,
  onAddBox,
  onRemoveBox,
  onChangeBox,
  chargedAmount,
  isPricing,
  submitting,
  submitLabel,
  submitPendingLabel,
  customers,
  onCustomerSelect,
  onRefreshRate,
}: {
  form: UseFormReturn<HubBookingFormData>;
  branches?: BranchWithServiceAreas[];
  office: Office | undefined;
  customers?: Customer[];
  onCustomerSelect?: (customer: Customer, party: "sender" | "receiver") => void;
  sellerName?: string | null;
  delhiveryPickupLocation?: string | null;
  boxRows: DelhiveryBoxRow[];
  onAddBox: () => void;
  onRemoveBox: (id: string) => void;
  onChangeBox: (id: string, field: keyof Omit<DelhiveryBoxRow, "id" | "isPrimary">, value: string) => void;
  chargedAmount: string;
  isPricing?: boolean;
  submitting?: boolean;
  submitLabel: string;
  submitPendingLabel: string;
  onRefreshRate: () => void;
}) {
  const [openSections, setOpenSections] = useState<string[]>(["pickup"]);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [pickupQuery, setPickupQuery] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);
  const [billingSame, setBillingSame] = useState(true);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const autoAppliedPickup = useRef(false);
  const { toast } = useToast();

  const partnerProduct = form.watch("partnerProduct");
  const accountMode = parseDelhiveryAccountMode(partnerProduct);
  const isB2bAccount = accountMode === DELHIVERY_ACCOUNT_B2B;

  const { data: clientsPayload } = useQuery<{ clients: DelhiveryClientRow[] }>({
    queryKey: ["/api/integrations/delhivery/clients"],
  });
  const clients = clientsPayload?.clients ?? [];
  const c2cClient = clients.find((row) => row.mode === "c2c");
  const b2bClient = clients.find((row) => row.mode === "b2b");

  const { data: pickupCatalog, isLoading: pickupLoading } = useQuery<DelhiveryPickupLocationsResponse>({
    queryKey: [
      "/api/integrations/delhivery/pickup-locations",
      accountMode,
      isB2bAccount ? b2bClient?.hqClientId : c2cClient?.hqClientId,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({ mode: isB2bAccount ? "b2b" : "c2c" });
      const hq = isB2bAccount ? b2bClient?.hqClientId : c2cClient?.hqClientId;
      if (hq) params.set("hqClientId", hq);
      const res = await apiRequest("GET", `/api/integrations/delhivery/pickup-locations?${params.toString()}`);
      return (await res.json()) as DelhiveryPickupLocationsResponse;
    },
  });
  const warehouses = pickupCatalog?.locations ?? [];

  const pickupName = form.watch("pickupLocationName");
  const senderName = form.watch("senderName");
  const senderAddress = form.watch("senderAddress");
  const senderCity = form.watch("senderCity");
  const senderPincode = form.watch("senderPincode");
  const receiverName = form.watch("receiverName");
  const receiverPhone = form.watch("receiverPhone");
  const receiverEmail = form.watch("receiverEmail");
  const receiverAddress = form.watch("receiverAddress");
  const receiverPincode = form.watch("receiverPincode");
  const receiverCity = form.watch("receiverCity");
  const paymentType = form.watch("orderPaymentType");
  const collectableAmount = form.watch("collectableAmount");
  const delhiveryPayment = paymentType === "cod" ? "cod" : "prepaid";
  const { errors: formErrors } = form.formState;
  // Account, invoice and COD fields live in collapsed sections; open them when they fail validation.
  useEffect(() => {
    const open: string[] = [];
    if (formErrors.invoiceNumber || formErrors.partnerProduct) open.push("order");
    if (formErrors.collectableAmount || formErrors.orderPaymentType) open.push("product");
    if (open.length) setOpenSections((prev) => Array.from(new Set([...prev, ...open])));
  }, [formErrors.invoiceNumber, formErrors.partnerProduct, formErrors.collectableAmount, formErrors.orderPaymentType]);
  const { data: serviceability, isFetching: serviceabilityLoading } = useDelhiveryServiceability(
    receiverPincode || "",
    delhiveryPayment,
  );
  const appliedServicePin = useRef("");
  const serviceType = form.watch("serviceType");
  const products = form.watch("products");
  const weight = form.watch("weight");
  const numberOfPieces = form.watch("numberOfPieces");

  useEffect(() => {
    const current = (form.getValues("partnerProduct") || "").trim();
    if (!current || (current !== DELHIVERY_ACCOUNT_C2C && current !== DELHIVERY_ACCOUNT_B2B)) {
      form.setValue("partnerProduct", DELHIVERY_ACCOUNT_C2C, { shouldDirty: false });
    }
  }, [form]);

  useEffect(() => {
    autoAppliedPickup.current = false;
  }, [accountMode]);

  useEffect(() => {
    const pin = extractIndianPincode(receiverAddress || "");
    if (pin && (form.getValues("receiverPincode") || "").replace(/\D/g, "").length !== 6) {
      form.setValue("receiverPincode", pin, { shouldDirty: true });
    }
  }, [form, receiverAddress]);

  useEffect(() => {
    const pin = (receiverPincode || "").replace(/\D/g, "").slice(0, 6);
    if (!serviceability?.serviceable || pin.length !== 6) return;
    if (appliedServicePin.current === pin) return;
    appliedServicePin.current = pin;
    if (serviceability.city) form.setValue("receiverCity", serviceability.city, { shouldDirty: true });
    if (serviceability.state) form.setValue("receiverState", serviceability.state, { shouldDirty: true });
  }, [form, receiverPincode, serviceability]);

  useEffect(() => {
    if (!warehouses.length || autoAppliedPickup.current) return;
    const current = (form.getValues("pickupLocationName") || "").trim().toLowerCase();
    const match =
      warehouses.find((row) => row.name.toLowerCase() === current) ||
      warehouses.find((row) => row.name.toLowerCase() === (delhiveryPickupLocation || "").trim().toLowerCase()) ||
      warehouses[0];
    if (!match) return;
    applyPickupWarehouse(form, match, sellerName, office?.phone);
    autoAppliedPickup.current = true;
  }, [warehouses, delhiveryPickupLocation, form, sellerName, office?.phone]);

  const pickupOptions = useMemo(() => {
    const q = pickupQuery.trim().toLowerCase();
    if (!q) return warehouses;
    return warehouses.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.address.toLowerCase().includes(q) ||
        row.pin.includes(q) ||
        row.phone.includes(q),
    );
  }, [pickupQuery, warehouses]);

  const consigneeComplete = Boolean(
    receiverName?.trim() && receiverPhone?.trim() && receiverAddress?.trim() && receiverPincode?.trim(),
  );
  const destinationReady = consigneeComplete && serviceability?.serviceable === true;
  const consigneeLabel = consigneeComplete
    ? `${receiverName} · ${receiverAddress}${receiverPincode ? ` · ${receiverPincode}` : ""}`
    : "";
  const boxCount = boxRows.reduce((sum, row) => sum + Math.max(1, parseInt(row.numberOfPieces || "1", 10) || 1), 0);
  const chargeableKg = boxRows.reduce((sum, row) => sum + (parseFloat(row.weight || "0") || 0), 0);
  const actualKg = chargeableKg > 0 ? chargeableKg : parseFloat(weight || "0") || 0;
  const volumeKg = volumetricKg(boxRows);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="space-y-4">
        <Accordion type="multiple" value={openSections} onValueChange={setOpenSections} className="space-y-3">
          <AccordionItem value="pickup" className={bookingSectionClass}>
            <AccordionTrigger className={bookingTriggerClass}>
              <BookingSectionTitle
                icon={MapPin}
                title="Pickup & Delivery Details"
                subtitle="Choose the pickup location and enter the consignee."
              />
            </AccordionTrigger>
            <AccordionContent className={bookingContentClass}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Pickup</Label>
                  <Popover open={pickupOpen} onOpenChange={setPickupOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="flex h-10 w-full items-center justify-between rounded-md border bg-background px-3 text-left text-sm"
                        data-testid="button-delhivery-pickup"
                      >
                        <span className={cn("flex min-w-0 items-center gap-2", !pickupName && "text-muted-foreground")}>
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span className="truncate">{pickupName || "Select Pickup Location"}</span>
                        </span>
                        <Search className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[min(28rem,var(--radix-popover-trigger-width))] p-2">
                      <Input
                        value={pickupQuery}
                        onChange={(event) => setPickupQuery(event.target.value)}
                        placeholder="Search by facility name or address"
                        className="mb-2"
                        data-testid="input-delhivery-pickup-search"
                      />
                      <ul className="max-h-64 space-y-1 overflow-y-auto">
                        {pickupOptions.map((row) => (
                          <li key={row.name}>
                            <button
                              type="button"
                              className="w-full rounded-md px-2 py-2 text-left hover:bg-accent"
                              onClick={() => {
                                applyPickupWarehouse(form, row, sellerName, office?.phone);
                                setPickupOpen(false);
                              }}
                            >
                              <p className="text-sm font-medium">{row.name}</p>
                              {row.address ? <p className="text-xs text-muted-foreground">{row.address}</p> : null}
                              {row.phone ? <p className="text-xs text-muted-foreground">{row.phone}</p> : null}
                            </button>
                          </li>
                        ))}
                        {pickupLoading ? (
                          <li className="px-2 py-3 text-sm text-muted-foreground">Loading Delhivery pickup locations…</li>
                        ) : pickupOptions.length === 0 ? (
                          <li className="px-2 py-3 text-sm text-muted-foreground">
                            {pickupCatalog?.message || "No Delhivery pickup location matches."}
                          </li>
                        ) : null}
                      </ul>
                      <a
                        href="https://one.delhivery.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block px-2 py-2 text-sm text-[#FF4907] hover:underline"
                      >
                        + Add new pickup location
                      </a>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-2">
                  <Label>Deliver to</Label>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={consigneeLabel}
                      placeholder="Consignee address"
                      className="bg-muted/40"
                      data-testid="input-delhivery-consignee-summary"
                    />
                    <SavedPartyLookup
                      compact
                      customers={customers}
                      testId="saved-delhivery-consignee"
                      placeholder="Search saved consignees"
                      onSelect={(customer) => onCustomerSelect?.(customer, "receiver")}
                      getSavePayload={() => partyPayloadFromForm(form.getValues(), "receiver")}
                      onSaved={(customer) => onCustomerSelect?.(customer, "receiver")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => setCustomerOpen(true)}
                      data-testid="button-delhivery-add-customer"
                    >
                      {consigneeComplete ? "Edit details" : "Add details +"}
                    </Button>
                  </div>
                  {(receiverPincode || "").replace(/\D/g, "").length === 6 ? (
                    <CourierServiceabilityStatus
                      loading={serviceabilityLoading}
                      status={serviceability}
                    />
                  ) : null}
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <Button
                  type="button"
                  disabled={!destinationReady}
                  onClick={() => setOpenSections((prev) => Array.from(new Set([...prev, "order"])))}
                  data-testid="button-delhivery-proceed"
                >
                  Proceed
                </Button>
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="order" className={bookingSectionClass}>
            <AccordionTrigger className={bookingTriggerClass}>
              <BookingSectionTitle
                icon={Package}
                title="Order Details"
                subtitle="Delivery account, seller and order reference."
              />
            </AccordionTrigger>
            <AccordionContent className={bookingContentClass}>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="partnerProduct"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Delhivery account</FormLabel>
                      <Select
                        value={parseDelhiveryAccountMode(field.value)}
                        onValueChange={(value) => {
                          field.onChange(value);
                          form.setValue("serviceType", "surface", { shouldDirty: true });
                        }}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-delhivery-account">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value={DELHIVERY_ACCOUNT_C2C}>
                            {delhiveryAccountLabel(DELHIVERY_ACCOUNT_C2C)}
                            {c2cClient?.name ? ` — ${c2cClient.name}` : ""}
                          </SelectItem>
                          <SelectItem value={DELHIVERY_ACCOUNT_B2B}>
                            {delhiveryAccountLabel(DELHIVERY_ACCOUNT_B2B)}
                            {b2bClient?.name ? ` — ${b2bClient.name}` : ""}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        {isB2bAccount
                          ? "Books an LR on your B2B Surface client (needs DELHIVERY_B2B_API_TOKEN)."
                          : "Books an Express AWB on your Domestic C2C client."}
                      </p>
                    </FormItem>
                  )}
                />
                <div className="space-y-1 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Seller detail</p>
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-semibold">{senderName || sellerName || office?.name || "—"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[senderAddress, senderCity, senderPincode].filter(Boolean).join(", ") || "Add pickup location to fill seller address"}
                  </p>
                </div>
                <FormField
                  control={form.control}
                  name="channelOrderId"
                  render={({ field }) => (
                    <FormItem className={isB2bAccount ? "" : "sm:col-span-2"}>
                      <FormLabel>Order ID / reference no.</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          readOnly
                          placeholder="Auto-assigned from booking queue"
                          className="bg-muted/40 font-mono"
                          data-testid="input-delhivery-order-id"
                          title="Assigned from the next Hub booking ID in the queue"
                        />
                      </FormControl>
                      <p className="text-[11px] text-muted-foreground">
                        Auto-assigned from the next ID in the booking queue.
                      </p>
                    </FormItem>
                  )}
                />
                {isB2bAccount ? (
                  <FormField
                    control={form.control}
                    name="invoiceNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Invoice number *</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="GST invoice no."
                            data-testid="input-delhivery-invoice-number"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : null}
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="product" className={bookingSectionClass}>
            <AccordionTrigger className={bookingTriggerClass}>
              <BookingSectionTitle
                icon={Box}
                title="Product & Package Details"
                subtitle="Item, payment mode, and box dimensions."
              />
            </AccordionTrigger>
            <AccordionContent className={cn(bookingContentClass, "space-y-5")}>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem]">
                <div className="space-y-2">
                  <Label>Product details</Label>
                  <ItemDescriptionLookup
                    value={products?.[0]?.name || ""}
                    placeholder="Search by SKU name or code"
                    testId="input-delhivery-sku"
                    onChange={(name) => form.setValue("products.0.name", name, { shouldDirty: true })}
                    onSelect={(item) => {
                      form.setValue("products.0.name", item.name, { shouldDirty: true });
                      form.setValue("products.0.hsn", item.hsn, { shouldDirty: true });
                      form.setValue("contentDescription", item.name, { shouldDirty: true });
                    }}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="products.0.unitPrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Unit price (INR)</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="e.g. 499"
                          data-testid="input-delhivery-unit-price"
                          onChange={(event) => {
                            field.onChange(event);
                            form.setValue("declaredValue", event.target.value, { shouldDirty: true });
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="products.0.hsn"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>HSN</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="491191" data-testid="input-delhivery-hsn" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="orderPaymentType"
                render={({ field }) => (
                  <FormItem className="max-w-xs">
                    <FormLabel>Payment mode</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-delhivery-payment-mode">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="prepaid">Prepaid</SelectItem>
                        <SelectItem value="cod">COD</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              {paymentType === "cod" ? (
                <FormField
                  control={form.control}
                  name="collectableAmount"
                  render={({ field }) => (
                    <FormItem className="max-w-xs">
                      <FormLabel>Collectable amount *</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" placeholder="COD amount" data-testid="input-delhivery-cod" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}

              <div className="space-y-3">
                <p className="text-sm font-medium">Box details</p>
                {boxRows.map((row, index) => (
                  <div key={row.id} className="grid items-end gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-[7.5rem_4.5rem_repeat(3,4.5rem)_7rem_auto]">
                    {index === 0 ? (
                      <FormField
                        control={form.control}
                        name="packagingType"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Packaging type</FormLabel>
                            <Select value={field.value || "cardboard"} onValueChange={field.onChange}>
                              <FormControl>
                                <SelectTrigger data-testid="select-delhivery-packaging">
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {PACKAGING_TYPES.map((type) => (
                                  <SelectItem key={type.value} value={type.value}>
                                    {type.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )}
                      />
                    ) : (
                      <div className="text-sm text-muted-foreground">Box {index + 1}</div>
                    )}
                    <div className="space-y-2">
                      <Label>No. of boxes</Label>
                      <Input
                        type="number"
                        min="1"
                        value={row.numberOfPieces}
                        onChange={(event) => onChangeBox(row.id, "numberOfPieces", event.target.value)}
                        data-testid={`input-delhivery-boxes-${index}`}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>L</Label>
                      <Input
                        type="number"
                        value={row.length}
                        onChange={(event) => onChangeBox(row.id, "length", event.target.value)}
                        data-testid={`input-delhivery-l-${index}`}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>B</Label>
                      <Input
                        type="number"
                        value={row.width}
                        onChange={(event) => onChangeBox(row.id, "width", event.target.value)}
                        data-testid={`input-delhivery-b-${index}`}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>H</Label>
                      <Input
                        type="number"
                        value={row.height}
                        onChange={(event) => onChangeBox(row.id, "height", event.target.value)}
                        data-testid={`input-delhivery-h-${index}`}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Package weight</Label>
                      <div className="flex gap-1">
                        <Input
                          type="number"
                          placeholder="gm"
                          value={kgToGm(row.weight)}
                          onChange={(event) => onChangeBox(row.id, "weight", gmToKg(event.target.value))}
                          data-testid={`input-delhivery-weight-${index}`}
                        />
                        <span className="flex h-10 items-center rounded-md border px-2 text-xs text-muted-foreground">gm</span>
                      </div>
                    </div>
                    {boxRows.length > 1 ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => onRemoveBox(row.id)}
                        disabled={row.isPrimary}
                        data-testid={`button-delhivery-remove-box-${index}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={boxRows.length >= 5}
                  onClick={onAddBox}
                  data-testid="button-delhivery-add-box"
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add another box size +
                </Button>
                <p className="text-xs text-muted-foreground">A maximum of 5 boxes can be added.</p>
                <VolumetricFormulaNote />
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                  Provide accurate shipment weight and dimensions. Quoted shipping charges are based on this information and can change if the shipment is verified after pickup.
                </p>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>

      <OrderSummaryCard
        partnerKey="delhivery"
        partnerName="Delhivery"
        rows={[
          { label: "Shipment Type", value: `Domestic · ${isB2bAccount ? "B2B" : "C2C"}` },
          { label: "Account", value: delhiveryAccountLabel(accountMode) },
          { label: "Service", value: serviceType === "air" ? "Express (Air)" : "Surface (Standard)" },
          { label: "Pickup from", value: pickupName || "—" },
          { label: "Deliver to", value: receiverCity || receiverName || "—" },
          { label: "Packages", value: boxCount || numberOfPieces || 1 },
          { label: "Payment Type", value: paymentType === "cod" ? "COD" : "Prepaid" },
          ...(paymentType === "cod"
            ? [{ label: "Collectable Amount", value: collectableAmount ? `₹${collectableAmount}` : "—", strong: true }]
            : []),
          { label: "Actual Weight", value: formatKg(actualKg) },
          { label: "Volumetric Weight", value: formatKg(volumeKg) },
          { label: "Chargeable Weight", value: formatKg(Math.max(actualKg, volumeKg)), strong: true },
        ]}
        amount={isPricing ? "…" : `₹${chargedAmount}`}
        amountLoading={isPricing}
        onRateCalculator={onRefreshRate}
        rateTestId="button-delhivery-rate"
        submit={
          <SummarySubmitButton
            disabled={!destinationReady}
            submitting={submitting}
            label={submitLabel}
            pendingLabel={submitPendingLabel}
          />
        }
      >
        <div className="space-y-2">
          <p className="text-sm font-medium">Shipping Method</p>
          <FormField
            control={form.control}
            name="serviceType"
            render={({ field }) => (
              <div className="grid grid-cols-2 gap-2">
                {([
                  { value: "surface", label: "Surface", hint: "Standard" },
                  { value: "air", label: "Express", hint: "Air" },
                ] as const).map((option) => {
                  const selected = serviceType === option.value;
                  // B2B (LTL) is a surface-only product.
                  const unavailable = isB2bAccount && option.value === "air";
                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={unavailable}
                      title={unavailable ? "B2B Surface ships by surface only" : undefined}
                      onClick={() => field.onChange(option.value)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                        selected ? "border-primary bg-orange-50 dark:bg-orange-500/15" : "border-border hover:bg-muted/50",
                        unavailable && "cursor-not-allowed opacity-50 hover:bg-transparent",
                      )}
                      data-testid={`button-delhivery-method-${option.value}`}
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2",
                          selected ? "border-primary" : "border-muted-foreground/40",
                        )}
                      >
                        {selected ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
                      </span>
                      <span className="leading-tight">
                        <span className={cn("block font-medium", selected && "text-primary")}>{option.label}</span>
                        <span className="text-xs text-muted-foreground">{option.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          />
        </div>
      </OrderSummaryCard>

      <Sheet open={customerOpen} onOpenChange={setCustomerOpen}>
        <SheetContent side="right" className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Add Customer Details</SheetTitle>
            <SheetDescription>Address details used for this Delhivery consignee.</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <SavedPartyLookup
              customers={customers}
              testId="saved-delhivery-sheet"
              placeholder="Search saved consignees"
              onSelect={(customer) => onCustomerSelect?.(customer, "receiver")}
              getSavePayload={() => partyPayloadFromForm(form.getValues(), "receiver")}
              onSaved={(customer) => onCustomerSelect?.(customer, "receiver")}
            />
            <p className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4" />
              Address Details
            </p>
            <FormField
              control={form.control}
              name="receiverName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Enter customer's full name" data-testid="input-delhivery-customer-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="receiverPhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact person number</FormLabel>
                    <FormControl>
                      <div className="flex gap-2">
                        <span className="flex h-10 items-center rounded-md border px-2 text-sm text-muted-foreground">+91</span>
                        <Input {...field} placeholder="10- digit number" data-testid="input-delhivery-customer-phone" />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email id (optional)</FormLabel>
                    <FormControl>
                      <Input {...field} type="email" placeholder="Enter email id" data-testid="input-delhivery-customer-email" />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="receiverAddress"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Address</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      autoComplete="street-address"
                      placeholder="Enter address"
                      className="resize-none"
                      data-testid="input-delhivery-customer-address"
                    />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">This will be used in the invoices that you will print</p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="receiverPincode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Pincode</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      autoComplete="postal-code"
                      inputMode="numeric"
                      placeholder="Enter pincode"
                      data-testid="input-delhivery-customer-pin"
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <CourierServiceabilityStatus
              loading={serviceabilityLoading && (receiverPincode || "").replace(/\D/g, "").length === 6}
              status={(receiverPincode || "").replace(/\D/g, "").length === 6 ? serviceability : null}
              idleLabel="Enter the 6-digit pincode to check Delhivery serviceability."
            />
            <FormField
              control={form.control}
              name="receiverCity"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>City</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="City" data-testid="input-delhivery-customer-city" />
                  </FormControl>
                </FormItem>
              )}
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={billingSame} onCheckedChange={(value) => setBillingSame(value === true)} />
              Billing address same as delivery address
            </label>
          </div>
          <SheetFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => setCustomerOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!destinationReady || savingCustomer}
              onClick={() => {
                void (async () => {
                  const payload = partyPayloadFromForm(form.getValues(), "receiver");
                  if (payload) {
                    setSavingCustomer(true);
                    try {
                      const saved = await upsertSavedParty(payload);
                      onCustomerSelect?.(saved, "receiver");
                    } catch (error) {
                      toast({
                        title: "Could not save consignee",
                        description: error instanceof Error ? error.message : "Details are still on this form.",
                        variant: "destructive",
                      });
                      setSavingCustomer(false);
                      return;
                    }
                    setSavingCustomer(false);
                  }
                  setCustomerOpen(false);
                })();
              }}
              data-testid="button-delhivery-save-customer"
            >
              {savingCustomer ? "Saving..." : "Save customer details"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
