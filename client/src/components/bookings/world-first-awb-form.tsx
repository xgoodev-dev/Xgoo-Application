import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookingSectionTitle,
  OrderSummaryCard,
  SummarySubmitButton,
  bookingSectionClass,
  bookingTriggerClass,
} from "@/components/bookings/booking-ui";
import type { UseFormReturn } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Boxes, ClipboardList, FileText, Globe2, IndianRupee, Loader2, MapPinned, Plus, Trash2, Truck, UserRound, type LucideIcon } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SavedPartyLookup } from "@/components/bookings/saved-party-lookup";
import { partyPayloadFromForm } from "@/lib/saved-party";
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
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  emptyHubProduct,
  HUB_CURRENCIES,
  HUB_INCO_TERMS,
  parseNum,
  productLineValue,
} from "@shared/hub-booking";
import {
  formatWorldFirstItemDescription,
  normalizeWorldFirstHsn,
  sortWorldFirstItemsFoodFirst,
  stripWorldFirstGiftDescription,
  volumetricKg,
  WORLD_FIRST_DOCUMENT_TYPES,
  WORLD_FIRST_EXPORT_REASONS,
} from "@shared/world-first-hsn";
import {
  findWorldFirstMaster,
  servicesForVendor,
  worldFirstCountryIso,
  worldFirstInternationalIso,
  WORLD_FIRST_DESTINATIONS,
  WORLD_FIRST_INTERNATIONAL_DESTINATIONS,
  WORLD_FIRST_PRODUCTS,
  WORLD_FIRST_STATIONS,
  WORLD_FIRST_VENDORS,
} from "@shared/world-first-masters";
import type { CourierPartner, Customer, Office } from "@shared/schema";
import { useSidebar } from "@/components/ui/sidebar";
import { ItemDescriptionLookup } from "./item-description-lookup";
import { CourierServiceabilityStatus, usePostalLookup, useWorldFirstServiceability } from "./courier-serviceability";
import { WorldFirstMasterLookup } from "./world-first-master-lookup";
import { WorldFirstWalletBar } from "./world-first-wallet-bar";
import type { HubBookingFormData } from "./hub-booking-schema";

export type WorldFirstPieceRow = {
  id: string;
  isPrimary: boolean;
  weight: string;
  length: string;
  width: string;
  height: string;
  numberOfPieces: string;
};

type ChargeRow = {
  id: string;
  description: string;
  amount: string;
  fuelApply: "yes" | "no";
  fuelAmt: string;
  taxApply: "yes" | "no";
  taxOnFuel: string;
  igst: string;
  sgst: string;
  cgst: string;
};

const CHARGE_DESCRIPTIONS = ["Freight", "Fuel Surcharge", "Handling", "ODA", "Other"];

const SECTION_META: Record<string, { icon: LucideIcon; subtitle?: string }> = {
  "Account Details": { icon: Globe2, subtitle: "Account and booking date. World First ships international only." },
  "Shipper Details": { icon: UserRound, subtitle: "Sender (shipper) contact and address." },
  "Consignee Details": { icon: MapPinned, subtitle: "Receiver (consignee) contact and address." },
  "Services Details": { icon: Truck, subtitle: "Destination, product, vendor and service." },
  "Shipment Details": { icon: ClipboardList, subtitle: "Payment, invoice and instructions." },
  "Pieces Details": { icon: Boxes, subtitle: "Package count, dimensions and weight." },
  "Product & Customs Details": { icon: FileText, subtitle: "Performa items, HSN and declared value." },
  "Charge Details": { icon: IndianRupee, subtitle: "Contract and other charges." },
};

function navyPill(label: string) {
  const meta = SECTION_META[label];
  if (!meta) {
    return <span className="text-sm font-semibold text-foreground">{label}</span>;
  }
  return <BookingSectionTitle icon={meta.icon} title={label} subtitle={meta.subtitle} />;
}

function CompactField({
  label,
  required,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <Label className="text-[11px] font-medium text-muted-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
    </div>
  );
}

function roundKg(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1000) / 1000;
}

function formatKg(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value > 10_000) return "0";
  return String(roundKg(value));
}

const EMPTY_PIECE_DRAFT = {
  weight: "",
  numberOfPieces: "1",
  length: "",
  width: "",
  height: "",
};

function filled(value?: string | null) {
  return Boolean((value || "").trim());
}

/**
 * The consignee destination decides the shipment type. World First has no domestic product
 * (only INTL DOCUMENT / INTL SAMPLE), so every destination offered here is a foreign country
 * and the booking is always international.
 */
function applyWorldFirstDestination(form: UseFormReturn<HubBookingFormData>, row: { name: string; code: string }) {
  const iso = worldFirstInternationalIso(row.code) || worldFirstInternationalIso(row.name);
  if (!iso) return;
  form.setValue("destinationCode", iso, { shouldDirty: true });
  form.setValue("destinationCountry", row.name, { shouldDirty: true });
  form.setValue("receiverCountry", row.name, { shouldDirty: true });
  form.setValue("shipmentType", "international", { shouldDirty: true });
  const currentCity = form.getValues("receiverCity");
  const currentAsDest = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, currentCity);
  if (currentAsDest && worldFirstCountryIso(currentAsDest.code)) {
    form.setValue("receiverCity", "", { shouldDirty: true });
  }
}

function phoneReady(value?: string | null) {
  return (value || "").replace(/\D/g, "").length >= 10;
}

export function WorldFirstAwbForm({
  form,
  office,
  partner,
  customers,
  onCustomerSelect,
  pieceRows,
  onAddPiece,
  onRemovePiece,
  onChangePiece,
  totalWeight,
  submitting,
  submitLabel,
  submitPendingLabel,
  clientId,
}: {
  form: UseFormReturn<HubBookingFormData>;
  office: Office | undefined;
  partner?: CourierPartner;
  customers?: Customer[];
  onCustomerSelect?: (customer: Customer, party: "sender" | "receiver") => void;
  pieceRows: WorldFirstPieceRow[];
  onAddPiece: (seed?: Partial<Omit<WorldFirstPieceRow, "id" | "isPrimary">>) => void;
  onRemovePiece: (id: string) => void;
  onChangePiece: (id: string, field: keyof Omit<WorldFirstPieceRow, "id" | "isPrimary">, value: string) => void;
  maxLength: number;
  maxWidth: number;
  maxHeight: number;
  totalWeight: number;
  submitting?: boolean;
  submitLabel: string;
  submitPendingLabel: string;
  clientId?: string | null;
}) {
  const [openSections, setOpenSections] = useState<string[]>([
    "account",
    "shipper",
    "consignee",
    "services",
    "shipment",
  ]);
  const [bookTime, setBookTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  });
  const [division, setDivision] = useState("5000");
  const [pieceDraft, setPieceDraft] = useState(EMPTY_PIECE_DRAFT);
  const sanitizedExplodedWeight = useRef(false);
  const [charges, setCharges] = useState<ChargeRow[]>([
    {
      id: "freight",
      description: "Freight",
      amount: "",
      fuelApply: "no",
      fuelAmt: "0.00",
      taxApply: "no",
      taxOnFuel: "0.00",
      igst: "0.00",
      sgst: "0.00",
      cgst: "0.00",
    },
  ]);
  const { state: sidebarState, isMobile } = useSidebar();
  const footerLeft = isMobile
    ? "0px"
    : sidebarState === "collapsed"
      ? "var(--sidebar-width-icon)"
      : "var(--sidebar-width)";

  const products = form.watch("products");
  const gstInvoice = form.watch("gstInvoice");
  const contractCharges = parseNum(form.watch("shippingCharges"));
  const otherCharges = parseNum(form.watch("giftwrapCharges"));
  const invoiceNumber = form.watch("invoiceNumber");
  const senderName = form.watch("senderName");
  const senderCity = form.watch("senderCity");
  const receiverCity = form.watch("receiverCity");
  const declaredValue = form.watch("declaredValue");
  const currency = form.watch("currency") || "INR";
  const numberOfPieces = form.watch("numberOfPieces") || "1";
  const weight = form.watch("weight");
  const partnerVendor = form.watch("partnerVendor") || "";
  const partnerService = form.watch("partnerService") || "";
  const vendorServices = useMemo(() => servicesForVendor(partnerVendor), [partnerVendor]);
  const orderDate = form.watch("orderDate");
  const senderAddress = form.watch("senderAddress");
  const senderPhone = form.watch("senderPhone");
  const senderPincode = form.watch("senderPincode");
  const receiverName = form.watch("receiverName");
  const receiverAddress = form.watch("receiverAddress");
  const receiverPincode = form.watch("receiverPincode");
  const receiverState = form.watch("receiverState");
  const receiverPhone = form.watch("receiverPhone");
  const receiverAlternatePhone = form.watch("receiverAlternatePhone");
  const destinationCountry = form.watch("destinationCountry");
  const destinationCode = form.watch("destinationCode");
  const partnerProduct = form.watch("partnerProduct");
  const originCode = form.watch("originCode");
  const originStation =
    findWorldFirstMaster(WORLD_FIRST_STATIONS, originCode) ||
    findWorldFirstMaster(WORLD_FIRST_STATIONS, senderCity);
  const destinationIso =
    worldFirstInternationalIso(destinationCode) || worldFirstInternationalIso(destinationCountry);
  const destinationStation = destinationIso
    ? findWorldFirstMaster(WORLD_FIRST_INTERNATIONAL_DESTINATIONS, destinationIso)
    : undefined;
  // Something was prefilled (enquiry, saved consignee, old draft) that is not a World First country.
  const destinationNotInternational =
    !destinationIso && Boolean((destinationCode || destinationCountry || "").trim());
  const serviceabilityCountry =
    worldFirstCountryIso(destinationCode) ||
    worldFirstCountryIso(destinationCountry) ||
    worldFirstCountryIso(destinationStation?.code) ||
    worldFirstCountryIso(destinationStation?.name) ||
    (/^\d{5}(-\d{4})?$/.test((receiverPincode || "").trim()) ? "US" : "");
  const { data: wfServiceability, isFetching: wfServiceabilityLoading } = useWorldFirstServiceability({
    country: serviceabilityCountry,
    pincode: receiverPincode || "",
  });
  const { data: shipperPlace } = usePostalLookup("IN", senderPincode || "");
  const appliedConsigneePin = useRef("");
  const appliedShipperPin = useRef("");
  const paymentMode = form.watch("paymentMode");
  const performaLine = (products || [])[0];

  // World First is international only: the destination country decides the type, never a toggle.
  const shipmentType = form.watch("shipmentType");
  useEffect(() => {
    if (shipmentType !== "international") {
      form.setValue("shipmentType", "international");
    }
  }, [form, shipmentType]);

  // The booking form is shared across courier tabs, so a Delhivery account (delhivery_c2c) can
  // linger in partnerProduct. Only World First products (INTL DOCUMENT / INTL SAMPLE) are valid.
  useEffect(() => {
    if (partnerProduct && !findWorldFirstMaster(WORLD_FIRST_PRODUCTS, partnerProduct)) {
      form.setValue("partnerProduct", "INTL SAMPLE");
    }
  }, [form, partnerProduct]);

  useEffect(() => {
    if (!partnerService) return;
    if (!vendorServices.some((row) => row.name === partnerService)) {
      form.setValue("partnerService", "");
    }
  }, [form, partnerService, vendorServices]);

  useEffect(() => {
    const pin = (receiverPincode || "").trim();
    if (!/^\d{5}(-\d{4})?$/.test(pin)) return;
    const currentIso =
      worldFirstCountryIso(form.getValues("destinationCode")) ||
      worldFirstCountryIso(form.getValues("destinationCountry"));
    if (currentIso && currentIso !== "IN") return;
    const us = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, "US");
    if (!us) return;
    applyWorldFirstDestination(form, us);
    appliedConsigneePin.current = "";
  }, [form, receiverPincode]);

  useEffect(() => {
    const pin = (receiverPincode || "").trim();
    if (!wfServiceability?.serviceable || !pin) return;
    const appliedKey = `${serviceabilityCountry}:${pin}`;
    if (appliedConsigneePin.current === appliedKey) return;
    if (!wfServiceability.city && !wfServiceability.state) return;
    appliedConsigneePin.current = appliedKey;
    const currentCity = form.getValues("receiverCity");
    const cityAsCountry = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, currentCity);
    if (
      wfServiceability.city &&
      (!currentCity || (cityAsCountry && worldFirstCountryIso(cityAsCountry.code)))
    ) {
      form.setValue("receiverCity", wfServiceability.city, { shouldDirty: true });
    }
    if (wfServiceability.state) {
      form.setValue("receiverState", wfServiceability.state, { shouldDirty: true });
    }
  }, [form, receiverPincode, serviceabilityCountry, wfServiceability]);

  useEffect(() => {
    const pin = (senderPincode || "").replace(/\D/g, "").slice(0, 6);
    if (pin.length !== 6 || !shipperPlace) return;
    if (appliedShipperPin.current === pin) return;
    appliedShipperPin.current = pin;
    if (shipperPlace.city) form.setValue("senderCity", shipperPlace.city, { shouldDirty: true });
    if (shipperPlace.state) form.setValue("senderState", shipperPlace.state, { shouldDirty: true });
  }, [form, senderPincode, shipperPlace]);

  useEffect(() => {
    if ((receiverPhone || "").trim() || !phoneReady(receiverAlternatePhone)) return;
    form.setValue("receiverPhone", (receiverAlternatePhone || "").replace(/\D/g, "").slice(-10), {
      shouldDirty: true,
    });
  }, [form, receiverAlternatePhone, receiverPhone]);

  const pieceStats = useMemo(() => {
    const div = parseNum(division) || 5000;
    return pieceRows.map((row) => {
      const pcs = Math.max(1, parseNum(row.numberOfPieces) || 1);
      const actualPcRaw = parseNum(row.weight);
      const actualPc = actualPcRaw > 5_000 ? 0 : actualPcRaw;
      const vol = roundKg(volumetricKg(parseNum(row.length), parseNum(row.width), parseNum(row.height), pcs, div));
      const actual = roundKg(actualPc * pcs);
      return { ...row, pcs, actualPc, actual, vol, chrg: Math.max(actual, vol) };
    });
  }, [pieceRows, division]);

  const draftPcs = Math.max(1, parseNum(pieceDraft.numberOfPieces) || 1);
  const draftActualPc = parseNum(pieceDraft.weight);
  const draftVol = roundKg(
    volumetricKg(
      parseNum(pieceDraft.length),
      parseNum(pieceDraft.width),
      parseNum(pieceDraft.height),
      draftPcs,
      parseNum(division) || 5000,
    ),
  );
  const draftActual = roundKg(draftActualPc * draftPcs);
  const draftChrg = Math.max(draftActual, draftVol);

  const totalActual = pieceStats.reduce((sum, row) => sum + row.actual, 0);
  const totalVol = pieceStats.reduce((sum, row) => sum + row.vol, 0);
  const chargeWeight = Math.max(totalActual, totalVol);
  const { data: liveRate, isFetching: rateLoading, isError: rateError, error: rateQueryError } = useQuery({
    queryKey: [
      "/api/integrations/world-first/rate",
      originCode,
      senderCity,
      destinationCountry,
      receiverPincode,
      partnerProduct,
      partnerVendor,
      partnerService,
      chargeWeight,
      totalVol,
    ],
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/integrations/world-first/rate", {
        originCode,
        originCity: senderCity,
        destinationCountry: destinationCountry || destinationCode,
        toPinCode: receiverPincode,
        weightKg: chargeWeight,
        volumetricKg: totalVol,
        product: partnerProduct,
        vendor: partnerVendor,
        service: partnerService,
      });
      return (await res.json()) as {
        quotes: Array<{
          vendor: string;
          service: string;
          product: string;
          grandTotal: number;
          amount: number;
          otherCharges: number;
          fuel: number;
          tax: number;
          displayDays: number | null;
        }>;
      };
    },
    enabled: Boolean(
      (destinationCountry || destinationCode) &&
        partnerProduct &&
        partnerVendor &&
        partnerService &&
        chargeWeight > 0,
    ),
    staleTime: 60_000,
  });
  const selectedRate = liveRate?.quotes?.[0];
  const canSubmit =
    filled(orderDate) &&
    filled(senderName) &&
    filled(senderCity) &&
    filled(senderAddress) &&
    phoneReady(senderPhone) &&
    filled(receiverName) &&
    filled(receiverAddress) &&
    filled(receiverPincode) &&
    filled(receiverCity) &&
    filled(receiverState) &&
    (phoneReady(receiverPhone) || phoneReady(receiverAlternatePhone)) &&
    Boolean(destinationIso) &&
    filled(partnerProduct) &&
    filled(partnerVendor) &&
    filled(partnerService) &&
    filled(paymentMode) &&
    chargeWeight > 0 &&
    filled(performaLine?.name) &&
    filled(performaLine?.hsn) &&
    wfServiceability?.serviceable !== false;
  const performaTotals = (products || []).reduce(
    (acc, product) => {
      const qty = parseNum(product.units);
      const wt = parseNum(product.weight);
      const amount = productLineValue(product);
      return {
        qty: acc.qty + qty,
        weight: acc.weight + wt,
        amount: acc.amount + amount,
        count: acc.count + ((product.name || "").trim() ? 1 : 0),
      };
    },
    { qty: 0, weight: 0, amount: 0, count: 0 },
  );
  const chargeTotal = contractCharges + otherCharges;
  useEffect(() => {
    if (office?.city && !form.getValues("originCode")) {
      const match = findWorldFirstMaster(WORLD_FIRST_STATIONS, office.city);
      if (match) {
        form.setValue("senderCity", match.name);
        form.setValue("originCode", match.code);
      }
    }
    if (!form.getValues("partnerProduct")) {
      form.setValue("partnerProduct", "INTL SAMPLE");
    }
    if (!form.getValues("partnerVendor")) {
      form.setValue("partnerVendor", "WORLD FIRST");
    }
    if (office?.name && !form.getValues("senderName")) {
      form.setValue("senderName", office.name);
    }
    if (office?.address && !form.getValues("senderAddress")) {
      form.setValue("senderAddress", office.address);
      form.setValue("senderCity", office.city || "");
      form.setValue("senderState", office.state || "");
      form.setValue("senderPincode", office.pincode || "");
    }
    if (office?.phone && !form.getValues("senderPhone")) {
      form.setValue("senderPhone", office.phone);
    }
    if (office?.email && !form.getValues("senderEmail")) {
      form.setValue("senderEmail", office.email);
    }
    if (office?.gstNumber) {
      if (!form.getValues("gstin")) form.setValue("gstin", office.gstNumber);
      if (!form.getValues("senderDocumentNo")) form.setValue("senderDocumentNo", office.gstNumber);
    }
    if (!form.getValues("senderCountry")) {
      form.setValue("senderCountry", "India");
    }
  }, [form, office]);

  useEffect(() => {
    if (sanitizedExplodedWeight.current) return;
    const primary = pieceRows[0];
    if (!primary) return;
    const exploded = parseNum(primary.weight) > 5_000 || /e\+/i.test(primary.weight || "");
    if (!exploded) return;
    sanitizedExplodedWeight.current = true;
    onChangePiece(primary.id, "weight", "");
  }, [onChangePiece, pieceRows]);

  const commitPieceDraft = () => {
    const hasBox =
      parseNum(pieceDraft.weight) > 0 ||
      (parseNum(pieceDraft.length) > 0 && parseNum(pieceDraft.width) > 0 && parseNum(pieceDraft.height) > 0);
    if (!hasBox) return;
    const primary = pieceRows[0];
    const primaryBlank = !parseNum(primary?.weight) && !parseNum(primary?.length);
    if (!primary || primaryBlank) {
      const id = primary?.id || "primary";
      onChangePiece(id, "weight", pieceDraft.weight);
      onChangePiece(id, "numberOfPieces", pieceDraft.numberOfPieces || "1");
      onChangePiece(id, "length", pieceDraft.length);
      onChangePiece(id, "width", pieceDraft.width);
      onChangePiece(id, "height", pieceDraft.height);
    } else {
      onAddPiece({
        weight: pieceDraft.weight,
        numberOfPieces: pieceDraft.numberOfPieces || "1",
        length: pieceDraft.length,
        width: pieceDraft.width,
        height: pieceDraft.height,
      });
    }
    setPieceDraft(EMPTY_PIECE_DRAFT);
  };

  useEffect(() => {
    if (performaTotals.amount > 0 && !declaredValue) {
      form.setValue("declaredValue", String(performaTotals.amount));
    }
  }, [declaredValue, form, performaTotals.amount]);

  useEffect(() => {
    if (!clientId) return;
    const current = (form.getValues("channelOrderId") || "").trim();
    // Reference No. on World First is the login ID (e.g. WF696), never the Hub booking number.
    if (!current || /^XG/i.test(current)) {
      form.setValue("channelOrderId", clientId, { shouldDirty: false });
    }
  }, [clientId, form]);

  const normalizePerformaProducts = (rows: HubBookingFormData["products"] = []) => {
    const named = rows
      .filter((row) => stripWorldFirstGiftDescription(row.name).length > 0 || (row.hsn || "").trim())
      .map((row) => {
        const hsn = normalizeWorldFirstHsn(row.hsn) || row.hsn || "";
        const name = formatWorldFirstItemDescription(row.name, hsn) || (row.name || "").trim();
        return { ...row, name, hsn };
      });
    const blanks = rows.filter(
      (row) => !stripWorldFirstGiftDescription(row.name) && !(row.hsn || "").trim(),
    );
    return [...sortWorldFirstItemsFoodFirst(named), ...blanks];
  };

  const addPerforma = () => {
    const normalized = normalizePerformaProducts(form.getValues("products") || []);
    form.setValue("products", [...normalized, emptyHubProduct()], { shouldDirty: true });
  };

  const removePerforma = (index: number) => {
    const next = [...(form.getValues("products") || [])];
    if (next.length <= 1) {
      form.setValue("products", [emptyHubProduct()], { shouldDirty: true });
      return;
    }
    next.splice(index, 1);
    form.setValue("products", normalizePerformaProducts(next), { shouldDirty: true });
  };

  const updateCharge = (id: string, patch: Partial<ChargeRow>) => {
    setCharges((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const inputClass = "h-9";

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0">
      <WorldFirstWalletBar className="mb-3" />
      <div className="pb-24 xl:pb-0">
      <Accordion type="multiple" value={openSections} onValueChange={setOpenSections} className="grid gap-3 lg:grid-cols-3">
        <AccordionItem value="account" className={cn(bookingSectionClass, "lg:col-span-3")}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Account Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                control={form.control}
                name="orderDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Book Date *</FormLabel>
                    <FormControl>
                      <Input {...field} type="date" className={inputClass} data-testid="input-wf-book-date" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <CompactField label="Time">
                <Input value={bookTime} className={inputClass} onChange={(event) => setBookTime(event.target.value)} data-testid="input-wf-book-time" />
              </CompactField>
              <CompactField label="Client Name *" className="lg:col-span-1">
                <Input value={senderName || office?.name || ""} className={inputClass} readOnly data-testid="input-wf-client-name" />
              </CompactField>
              <CompactField label="Client ID">
                <Input value={clientId || ""} className={inputClass} readOnly data-testid="input-wf-client-id" />
              </CompactField>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="shipper" className={bookingSectionClass}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Shipper Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <CompactField label="Origin *" className="sm:col-span-2">
                <WorldFirstMasterLookup
                  title="Origin"
                  value={originStation?.name || senderCity || ""}
                  codeValue={originStation?.code || originCode || ""}
                  rows={WORLD_FIRST_STATIONS}
                  showCode
                  testId="input-wf-origin"
                  onSelect={(row) => {
                    form.setValue("originCode", row.code, { shouldDirty: true });
                    const currentCity = form.getValues("senderCity");
                    const previous = findWorldFirstMaster(WORLD_FIRST_STATIONS, originCode);
                    if (!currentCity || (previous && currentCity === previous.name)) {
                      form.setValue("senderCity", row.name, { shouldDirty: true });
                    }
                  }}
                />
              </CompactField>
              <CompactField label="Company Name *" className="sm:col-span-2">
                <div className="flex gap-1">
                  <FormField
                    control={form.control}
                    name="senderName"
                    render={({ field }) => (
                      <FormItem className="flex-1 space-y-0">
                        <FormControl>
                          <Input {...field} className={inputClass} data-testid="input-wf-shipper-company" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <SavedPartyLookup
                    compact
                    customers={customers}
                    testId="saved-wf-shipper"
                    placeholder="Search saved shippers"
                    onSelect={(customer) => onCustomerSelect?.(customer, "sender")}
                    getSavePayload={() => partyPayloadFromForm(form.getValues(), "sender")}
                    onSaved={(customer) => onCustomerSelect?.(customer, "sender")}
                  />
                </div>
              </CompactField>
              <FormField
                control={form.control}
                name="senderContactName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Contact Name</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-contact" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderAddress"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Address 1</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-address1" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderAddressLine2"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="text-[11px] text-muted-foreground">Address 2</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-address2" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderPincode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Pincode</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-pincode" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderCity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">City</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-city" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderState"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">State</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-state" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderAlternatePhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Telephone</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-tel" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderPhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Mobile No.</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-mobile" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">E-Mail</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-email" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderCountry"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Country</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-country" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="iec"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">IEC No.</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-shipper-iec" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderDocumentType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Document Type</FormLabel>
                    <Select value={field.value || "GSTIN (Normal)"} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className={inputClass} data-testid="select-wf-shipper-doc-type">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {WORLD_FIRST_DOCUMENT_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senderDocumentNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Document No.</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className={inputClass}
                        data-testid="input-wf-shipper-doc-no"
                        onChange={(event) => {
                          field.onChange(event);
                          const value = event.target.value.trim();
                          form.setValue("gstin", event.target.value, { shouldDirty: true });
                          const compact = value.replace(/\s+/g, "").toUpperCase();
                          const digits = value.replace(/\D/g, "");
                          if (/^[0-9A-Z]{15}$/.test(compact)) {
                            form.setValue("senderDocumentType", "GSTIN (Normal)", { shouldDirty: true });
                          } else if (/^\d{12}$/.test(digits)) {
                            form.setValue("senderDocumentType", "Aadhaar", { shouldDirty: true });
                          }
                        }}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="consignee" className={bookingSectionClass}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Consignee Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <CompactField label="Destination *" className="sm:col-span-2">
                <WorldFirstMasterLookup
                  title="Destination"
                  value={destinationStation?.name || destinationCountry || ""}
                  codeValue={destinationStation?.code || destinationCode || ""}
                  rows={WORLD_FIRST_INTERNATIONAL_DESTINATIONS}
                  showCode
                  testId="input-wf-destination"
                  onSelect={(row) => applyWorldFirstDestination(form, row)}
                />
                {destinationNotInternational ? (
                  <p className="text-[11px] text-destructive" data-testid="text-wf-destination-domestic">
                    World First books international shipments only. Choose the destination country, or use
                    Delhivery for shipments within India.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">International shipment · choose the destination country.</p>
                )}
              </CompactField>
              <FormField
                control={form.control}
                name="receiverName"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="text-[11px] text-muted-foreground">Company Name *</FormLabel>
                    <div className="flex gap-1">
                      <FormControl>
                        <Input {...field} className={inputClass} data-testid="input-wf-consignee-company" />
                      </FormControl>
                      <SavedPartyLookup
                        compact
                        customers={customers}
                        testId="saved-wf-consignee"
                        placeholder="Search saved consignees"
                        onSelect={(customer) => onCustomerSelect?.(customer, "receiver")}
                        getSavePayload={() => partyPayloadFromForm(form.getValues(), "receiver")}
                        onSaved={(customer) => onCustomerSelect?.(customer, "receiver")}
                      />
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverContactName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Contact Name</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-contact" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverAddress"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Address 1 *</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-address1" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverAddressLine2"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="text-[11px] text-muted-foreground">Address 2</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-address2" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverPincode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Pincode *</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} autoComplete="postal-code" data-testid="input-wf-consignee-pincode" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <div className="sm:col-span-2">
                <CourierServiceabilityStatus
                  loading={wfServiceabilityLoading}
                  status={wfServiceability}
                  idleLabel="Choose a destination country to check World First serviceability."
                />
              </div>
              <FormField
                control={form.control}
                name="receiverCity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">City *</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-city" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverState"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">State *</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-state" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverAlternatePhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Telephone *</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-tel" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverPhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Mobile No.</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-mobile" />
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
                    <FormLabel className="text-[11px] text-muted-foreground">E-Mail</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-email" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="destinationCountry"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Country</FormLabel>
                    <Select
                      value={destinationIso || undefined}
                      onValueChange={(code) => {
                        const row = findWorldFirstMaster(WORLD_FIRST_INTERNATIONAL_DESTINATIONS, code);
                        if (!row) return;
                        applyWorldFirstDestination(form, row);
                        field.onChange(row.name);
                      }}
                    >
                      <FormControl>
                        <SelectTrigger className={inputClass} data-testid="select-wf-consignee-country">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {WORLD_FIRST_INTERNATIONAL_DESTINATIONS.map((country) => (
                          <SelectItem key={country.code} value={country.code}>
                            {country.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverDocumentType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Document Type</FormLabel>
                    <Select value={field.value || "none"} onValueChange={(value) => field.onChange(value === "none" ? "" : value)}>
                      <FormControl>
                        <SelectTrigger className={inputClass} data-testid="select-wf-consignee-doc-type">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">Select</SelectItem>
                        {WORLD_FIRST_DOCUMENT_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="receiverDocumentNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Document No.</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-consignee-doc-no" />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="services" className={bookingSectionClass}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Services Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4">
            <div className="grid gap-3">
              <CompactField label="Product *">
                <WorldFirstMasterLookup
                  title="Product"
                  value={form.watch("partnerProduct") || ""}
                  rows={WORLD_FIRST_PRODUCTS}
                  testId="input-wf-product"
                  onSelect={(row) => form.setValue("partnerProduct", row.name, { shouldDirty: true })}
                />
              </CompactField>
              <CompactField label="Vendor *">
                <WorldFirstMasterLookup
                  title="Vendor"
                  value={partnerVendor}
                  rows={WORLD_FIRST_VENDORS}
                  testId="input-wf-vendor"
                  onSelect={(row) => {
                    form.setValue("partnerVendor", row.name, { shouldDirty: true });
                    const nextServices = servicesForVendor(row.name);
                    const stillValid = nextServices.some(
                      (service) => service.name === form.getValues("partnerService"),
                    );
                    if (!stillValid) {
                      form.setValue("partnerService", nextServices.length === 1 ? nextServices[0].name : "", {
                        shouldDirty: true,
                      });
                    }
                  }}
                />
              </CompactField>
              <CompactField label="Service *">
                <WorldFirstMasterLookup
                  title={partnerVendor ? `Service (${partnerVendor})` : "Service"}
                  value={partnerService}
                  rows={vendorServices}
                  nameHeader="Service Name"
                  codeHeader="Vendor Code"
                  testId="input-wf-service"
                  disabled={!partnerVendor}
                  disabledHint="Select Vendor first"
                  onSelect={(row) => form.setValue("partnerService", row.name, { shouldDirty: true })}
                />
              </CompactField>
              {(destinationCountry || destinationCode) && partnerVendor && partnerService ? (
                <div className="rounded-lg border bg-muted/40 px-3 py-2 text-xs" data-testid="wf-live-rate">
                  {rateLoading ? (
                    <p className="flex items-center gap-1.5 text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Fetching World First customer rate…
                    </p>
                  ) : rateError ? (
                    <p className="text-destructive">
                      {rateQueryError instanceof Error
                        ? rateQueryError.message
                        : "Could not load World First customer rate."}
                    </p>
                  ) : selectedRate ? (
                    <div className="space-y-1">
                      <p className="font-medium text-zinc-900">
                        Live World First rate · {selectedRate.vendor} · {selectedRate.service}
                      </p>
                      <p className="text-lg font-semibold text-zinc-900">
                        {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
                          selectedRate.grandTotal,
                        )}
                      </p>
                      <p className="text-muted-foreground">
                        {[
                          selectedRate.amount ? `amount ₹${selectedRate.amount.toFixed(2)}` : "",
                          selectedRate.otherCharges ? `other ₹${selectedRate.otherCharges.toFixed(2)}` : "",
                          selectedRate.fuel ? `fuel ₹${selectedRate.fuel.toFixed(2)}` : "",
                          selectedRate.tax ? `tax ₹${selectedRate.tax.toFixed(2)}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      No World First customer rate for this origin, destination, vendor and service.
                    </p>
                  )}
                </div>
              ) : null}
              <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-1">
                <FormField
                  control={form.control}
                  name="declaredValue"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Shipment Value</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" className={inputClass} data-testid="input-wf-shipment-value" />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">&nbsp;</FormLabel>
                      <Select value={field.value || "INR"} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className={inputClass} data-testid="select-wf-currency">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {HUB_CURRENCIES.map((code) => (
                            <SelectItem key={code} value={code}>
                              {code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>
              <CompactField label="Pieces *">
                <Input value={numberOfPieces} readOnly className={inputClass} data-testid="input-wf-pieces-summary" />
              </CompactField>
              <CompactField label="Actual Weight *">
                <div className="flex gap-1">
                  <Input value={totalActual ? String(totalActual) : weight || ""} readOnly className={inputClass} />
                  <span className="flex h-9 items-center rounded-md border px-2 text-xs text-muted-foreground">Kgs</span>
                </div>
              </CompactField>
              <div className="grid grid-cols-2 gap-2">
                <CompactField label="Volumetric Weight">
                  <Input value={totalVol ? String(totalVol) : "0"} readOnly className={inputClass} />
                </CompactField>
                <CompactField label="Charge Weight *">
                  <Input value={chargeWeight ? String(chargeWeight) : "0"} readOnly className={inputClass} />
                </CompactField>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.watch("commercial") === "yes"}
                    onCheckedChange={(checked) => {
                      form.setValue("commercial", checked ? "yes" : "no", { shouldDirty: true });
                      // Xpresion: commercial exports go as CSB 5 (IsCommercial); gifts/samples as CSB 4.
                      form.setValue("customsDocumentType", checked ? "csb5" : "csb4", { shouldDirty: true });
                    }}
                  />
                  Commercial
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.watch("oda") === "yes"}
                    onCheckedChange={(checked) => form.setValue("oda", checked ? "yes" : "no", { shouldDirty: true })}
                  />
                  ODA
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.watch("medicalCharges") === "yes"}
                    onCheckedChange={(checked) => form.setValue("medicalCharges", checked ? "yes" : "no", { shouldDirty: true })}
                  />
                  Medical Charges
                </label>
              </div>
              <p className="text-[11px] text-muted-foreground">{partner?.name || "World First"} · {currency}</p>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="pieces" className={cn(bookingSectionClass, "lg:col-span-3")}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Pieces Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4 pt-3">
            <div className="mb-3 flex flex-wrap items-end gap-2">
              <CompactField label="Measurement Unit">
                <Input value="Centimeter" readOnly className={cn(inputClass, "w-32")} />
              </CompactField>
              <CompactField label="Actl Weight/PC">
                <Input
                  type="number"
                  min="0"
                  step="0.001"
                  className={cn(inputClass, "w-24")}
                  value={pieceDraft.weight}
                  onChange={(event) => setPieceDraft((prev) => ({ ...prev, weight: event.target.value }))}
                  data-testid="input-wf-piece-weight"
                />
              </CompactField>
              <CompactField label="No. Of Pieces">
                <Input
                  type="number"
                  min="1"
                  className={cn(inputClass, "w-24")}
                  value={pieceDraft.numberOfPieces}
                  onChange={(event) => setPieceDraft((prev) => ({ ...prev, numberOfPieces: event.target.value }))}
                  data-testid="input-wf-piece-count"
                />
              </CompactField>
              <CompactField label="Length">
                <Input
                  type="number"
                  min="0"
                  className={cn(inputClass, "w-20")}
                  value={pieceDraft.length}
                  onChange={(event) => setPieceDraft((prev) => ({ ...prev, length: event.target.value }))}
                />
              </CompactField>
              <CompactField label="Width">
                <Input
                  type="number"
                  min="0"
                  className={cn(inputClass, "w-20")}
                  value={pieceDraft.width}
                  onChange={(event) => setPieceDraft((prev) => ({ ...prev, width: event.target.value }))}
                />
              </CompactField>
              <CompactField label="Height">
                <Input
                  type="number"
                  min="0"
                  className={cn(inputClass, "w-20")}
                  value={pieceDraft.height}
                  onChange={(event) => setPieceDraft((prev) => ({ ...prev, height: event.target.value }))}
                />
              </CompactField>
              <CompactField label="Division">
                <Input value={division} className={cn(inputClass, "w-20")} onChange={(event) => setDivision(event.target.value)} />
              </CompactField>
              <CompactField label="Vol Weight">
                <Input readOnly className={cn(inputClass, "w-24")} value={formatKg(draftVol)} />
              </CompactField>
              <CompactField label="Chrg Weight">
                <Input readOnly className={cn(inputClass, "w-24")} value={formatKg(draftChrg)} />
              </CompactField>
              <Button type="button" size="sm" className="h-9 bg-slate-800 text-white hover:bg-slate-700" onClick={commitPieceDraft} data-testid="button-wf-add-piece">
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add
              </Button>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    {["Child AWB", "Actl Weight/PCS", "Pieces", "Length", "Breadth", "Height", "Volumetric Weight", "Charge Weight", "Action"].map((head) => (
                      <th key={head} className="px-3 py-2 text-left text-xs font-semibold">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pieceStats.filter((row) => parseNum(row.weight) > 0 || parseNum(row.length) > 0).map((row, index) => (
                    <tr key={row.id} className="border-t">
                      <td className="px-3 py-2 text-muted-foreground">{index === 0 ? "—" : ""}</td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min="0"
                          step="0.001"
                          className={cn(inputClass, "h-8 w-24")}
                          value={row.weight}
                          onChange={(event) => onChangePiece(row.id, "weight", event.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min="1"
                          className={cn(inputClass, "h-8 w-20")}
                          value={row.numberOfPieces}
                          onChange={(event) => onChangePiece(row.id, "numberOfPieces", event.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input type="number" min="0" className={cn(inputClass, "h-8 w-20")} value={row.length} onChange={(event) => onChangePiece(row.id, "length", event.target.value)} />
                      </td>
                      <td className="px-3 py-2">
                        <Input type="number" min="0" className={cn(inputClass, "h-8 w-20")} value={row.width} onChange={(event) => onChangePiece(row.id, "width", event.target.value)} />
                      </td>
                      <td className="px-3 py-2">
                        <Input type="number" min="0" className={cn(inputClass, "h-8 w-20")} value={row.height} onChange={(event) => onChangePiece(row.id, "height", event.target.value)} />
                      </td>
                      <td className="px-3 py-2">{formatKg(row.vol)}</td>
                      <td className="px-3 py-2">{formatKg(row.chrg)}</td>
                      <td className="px-3 py-2">
                        {!row.isPrimary ? (
                          <Button type="button" size="icon" variant="ghost" onClick={() => onRemovePiece(row.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="performa" className={cn(bookingSectionClass, "lg:col-span-3")}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Product & Customs Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4 pt-3">
            <div className="mb-4 rounded-lg border p-3">
              <p className="mb-3 text-sm font-semibold">Manifest GST Detail</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FormField
                  control={form.control}
                  name="customsDocumentType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">CSB_Type</FormLabel>
                      <Select
                        value={field.value || "csb4"}
                        onValueChange={(value) => {
                          field.onChange(value);
                          form.setValue("commercial", value === "csb5" ? "yes" : "no", { shouldDirty: true });
                        }}
                      >
                        <FormControl>
                          <SelectTrigger className={inputClass} data-testid="select-wf-csb">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="csb4">CSB 4</SelectItem>
                          <SelectItem value="csb5">CSB 5</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="incoTerms"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Term Of Invoice</FormLabel>
                      <Select value={field.value || "none"} onValueChange={(value) => field.onChange(value === "none" ? "" : value)}>
                        <FormControl>
                          <SelectTrigger className={inputClass} data-testid="select-wf-inco">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">Select</SelectItem>
                          {HUB_INCO_TERMS.map((term) => (
                            <SelectItem key={term} value={term}>
                              {term}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <CompactField label="GST Invoice">
                  <div className="flex h-9 overflow-hidden rounded-md border">
                    {(["yes", "no"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={cn(
                          "flex-1 text-sm capitalize",
                          (gstInvoice || "no") === value ? "bg-emerald-600 text-white" : "bg-background",
                        )}
                        onClick={() => form.setValue("gstInvoice", value, { shouldDirty: true })}
                      >
                        {value === "yes" ? "Yes" : "No"}
                      </button>
                    ))}
                  </div>
                </CompactField>
                <FormField
                  control={form.control}
                  name="invoiceNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Invoice No</FormLabel>
                      <FormControl>
                        <Input {...field} className={inputClass} data-testid="input-wf-invoice-number" />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="invoiceDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Invoice Date</FormLabel>
                      <FormControl>
                        <Input {...field} type="date" className={inputClass} data-testid="input-wf-invoice-date" />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="departmentNo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Department No</FormLabel>
                      <FormControl>
                        <Input {...field} className={inputClass} data-testid="input-wf-department" />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="shipmentPurpose"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Export Reason</FormLabel>
                      <Select value={field.value || WORLD_FIRST_EXPORT_REASONS[0]} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className={inputClass} data-testid="select-wf-export-reason">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {WORLD_FIRST_EXPORT_REASONS.map((reason) => (
                            <SelectItem key={reason} value={reason}>
                              {reason}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="invoiceFormat"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-[11px] text-muted-foreground">Format</FormLabel>
                      <Select value={field.value || "none"} onValueChange={(value) => field.onChange(value === "none" ? "" : value)}>
                        <FormControl>
                          <SelectTrigger className={inputClass} data-testid="select-wf-invoice-format">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">Select</SelectItem>
                          <SelectItem value="Standard">Standard</SelectItem>
                          <SelectItem value="Annexure">Annexure</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {(products || []).map((product, index) => {
              const amount = productLineValue(product);
              const igstAmt = amount * (parseNum(product.taxPercent) / 100);
              return (
                <div key={product.id || index} className="mb-3 flex flex-wrap items-end gap-2">
                  <CompactField label="Box No">
                    <Input
                      className={cn(inputClass, "w-20")}
                      value={product.boxNo || "1"}
                      onChange={(event) => form.setValue(`products.${index}.boxNo`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <CompactField label="Packages">
                    <Input
                      className={cn(inputClass, "w-20")}
                      value={product.packages || product.units || "1"}
                      onChange={(event) => form.setValue(`products.${index}.packages`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <CompactField label="Description" className="min-w-[14rem] flex-1">
                    <ItemDescriptionLookup
                      catalog="world-first"
                      value={product.name || ""}
                      placeholder="Description"
                      testId={`input-wf-performa-desc-${index}`}
                      onChange={(name) => {
                        form.setValue(`products.${index}.name`, name, { shouldDirty: true });
                        form.setValue(`products.${index}.hsn`, "", { shouldDirty: true });
                      }}
                      onSelect={(item) => {
                        const hsn = normalizeWorldFirstHsn(item.hsn) || item.hsn;
                        const name = formatWorldFirstItemDescription(item.name, hsn);
                        const rows = [...(form.getValues("products") || [])];
                        rows[index] = { ...rows[index], name, hsn };
                        form.setValue("products", normalizePerformaProducts(rows), { shouldDirty: true });
                        if (!form.getValues("contentDescription")) {
                          form.setValue("contentDescription", stripWorldFirstGiftDescription(item.name), {
                            shouldDirty: true,
                          });
                        }
                      }}
                    />
                  </CompactField>
                  <CompactField label="HSN Code">
                    <Input
                      className={cn(inputClass, "w-28 font-mono")}
                      value={product.hsn || ""}
                      onChange={(event) =>
                        form.setValue(`products.${index}.hsn`, event.target.value, { shouldDirty: true })
                      }
                      onBlur={(event) => {
                        const hsn = normalizeWorldFirstHsn(event.target.value);
                        if (!hsn) return;
                        const rows = [...(form.getValues("products") || [])];
                        const current = rows[index];
                        if (!current) return;
                        rows[index] = {
                          ...current,
                          hsn,
                          name: formatWorldFirstItemDescription(current.name, hsn) || current.name,
                        };
                        form.setValue("products", normalizePerformaProducts(rows), { shouldDirty: true });
                      }}
                      data-testid={`input-wf-performa-hsn-${index}`}
                    />
                  </CompactField>
                  <CompactField label="Quantity">
                    <Input
                      type="number"
                      className={cn(inputClass, "w-20")}
                      value={product.units || "1"}
                      onChange={(event) => form.setValue(`products.${index}.units`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <CompactField label="Weight">
                    <Input
                      type="number"
                      className={cn(inputClass, "w-20")}
                      value={product.weight || ""}
                      onChange={(event) => form.setValue(`products.${index}.weight`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <CompactField label="Unit">
                    <Select
                      value={product.unit || "PCS"}
                      onValueChange={(value) => form.setValue(`products.${index}.unit`, value, { shouldDirty: true })}
                    >
                      <SelectTrigger className={cn(inputClass, "w-20")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PCS">PCS</SelectItem>
                        <SelectItem value="SET">SET</SelectItem>
                        <SelectItem value="KGS">KGS</SelectItem>
                      </SelectContent>
                    </Select>
                  </CompactField>
                  <CompactField label="Rate">
                    <Input
                      type="number"
                      className={cn(inputClass, "w-24")}
                      value={product.unitPrice || ""}
                      onChange={(event) => form.setValue(`products.${index}.unitPrice`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <CompactField label="Amount">
                    <Input readOnly className={cn(inputClass, "w-24")} value={amount ? amount.toFixed(2) : ""} />
                  </CompactField>
                  <CompactField label="IGST %">
                    <Input
                      type="number"
                      className={cn(inputClass, "w-20")}
                      value={product.taxPercent || ""}
                      onChange={(event) => form.setValue(`products.${index}.taxPercent`, event.target.value, { shouldDirty: true })}
                    />
                  </CompactField>
                  <Button type="button" size="sm" className="h-9 bg-slate-800 text-white hover:bg-slate-700" onClick={addPerforma} data-testid="button-wf-add-performa">
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add
                  </Button>
                  {index > 0 ? (
                    <Button type="button" size="icon" variant="ghost" className="h-9 w-9" onClick={() => removePerforma(index)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                  <span className="sr-only">{igstAmt}</span>
                </div>
              );
            })}

            <div className="mb-2 flex flex-wrap justify-between gap-3 text-sm text-muted-foreground">
              <span>Total Record: {performaTotals.count}</span>
              <span>Quantity: {performaTotals.qty}</span>
              <span>Weight: {performaTotals.weight}</span>
              <span>Amount: {performaTotals.amount.toFixed(2)}</span>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    {["Box No", "Package", "Description", "HS Code", "Quantity", "Weight", "Unit", "Rate", "Amount", "IGST %", "IGST Amount", "Action"].map((head) => (
                      <th key={head} className="px-3 py-2 text-left text-xs font-semibold">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(products || [])
                    .filter((product) => (product.name || "").trim())
                    .map((product, index) => {
                      const amount = productLineValue(product);
                      const igstAmt = amount * (parseNum(product.taxPercent) / 100);
                      return (
                        <tr key={product.id || index} className="border-t">
                          <td className="px-3 py-2">{product.boxNo || "1"}</td>
                          <td className="px-3 py-2">{product.packages || product.units || "1"}</td>
                          <td className="px-3 py-2">{product.name}</td>
                          <td className="px-3 py-2 font-mono">{product.hsn}</td>
                          <td className="px-3 py-2">{product.units}</td>
                          <td className="px-3 py-2">{product.weight || 0}</td>
                          <td className="px-3 py-2">{product.unit || "PCS"}</td>
                          <td className="px-3 py-2">{product.unitPrice || 0}</td>
                          <td className="px-3 py-2">{amount.toFixed(2)}</td>
                          <td className="px-3 py-2">{product.taxPercent || 0}</td>
                          <td className="px-3 py-2">{igstAmt.toFixed(2)}</td>
                          <td className="px-3 py-2">
                            <Button type="button" size="icon" variant="ghost" onClick={() => removePerforma(index)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="charges" className={cn(bookingSectionClass, "lg:col-span-3")}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Charge Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4 pt-3">
            <div className="mb-3 grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
              <FormField
                control={form.control}
                name="shippingCharges"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Contract Charges</FormLabel>
                    <FormControl>
                      <Input {...field} type="number" className={inputClass} data-testid="input-wf-contract-charges" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="giftwrapCharges"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Other Charges</FormLabel>
                    <FormControl>
                      <Input {...field} type="number" className={inputClass} data-testid="input-wf-other-charges" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <CompactField label="Total">
                <Input readOnly className={inputClass} value={chargeTotal.toFixed(2)} />
              </CompactField>
              <CompactField label="Surcharge">
                <Input readOnly className={inputClass} value="0.00" />
              </CompactField>
              <CompactField label="IGST">
                <Input readOnly className={inputClass} value="0.00" />
              </CompactField>
              <CompactField label="CGST">
                <Input readOnly className={inputClass} value="0.00" />
              </CompactField>
              <CompactField label="SGST">
                <Input readOnly className={inputClass} value="0.00" />
              </CompactField>
              <CompactField label="Total Amount">
                <Input readOnly className={inputClass} value={chargeTotal.toFixed(2)} />
              </CompactField>
            </div>
            {charges.map((row) => {
              const itemTotal = parseNum(row.amount) + parseNum(row.fuelAmt) + parseNum(row.igst) + parseNum(row.sgst) + parseNum(row.cgst);
              return (
                <div key={row.id} className="mb-3 flex flex-wrap items-end gap-2">
                  <CompactField label="Description *">
                    <Select value={row.description} onValueChange={(value) => updateCharge(row.id, { description: value })}>
                      <SelectTrigger className={cn(inputClass, "w-40")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CHARGE_DESCRIPTIONS.map((desc) => (
                          <SelectItem key={desc} value={desc}>
                            {desc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </CompactField>
                  <CompactField label="Item Amount *">
                    <Input
                      type="number"
                      className={cn(inputClass, "w-24")}
                      value={row.amount}
                      onChange={(event) => {
                        updateCharge(row.id, { amount: event.target.value });
                        form.setValue("shippingCharges", event.target.value, { shouldDirty: true });
                      }}
                    />
                  </CompactField>
                  <CompactField label="Item Fuel">
                    <Select value={row.fuelApply} onValueChange={(value: "yes" | "no") => updateCharge(row.id, { fuelApply: value })}>
                      <SelectTrigger className={cn(inputClass, "w-20")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="no">No</SelectItem>
                        <SelectItem value="yes">Yes</SelectItem>
                      </SelectContent>
                    </Select>
                  </CompactField>
                  <CompactField label="Tax On Fuel">
                    <Select value={row.taxApply} onValueChange={(value: "yes" | "no") => updateCharge(row.id, { taxApply: value })}>
                      <SelectTrigger className={cn(inputClass, "w-20")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="no">No</SelectItem>
                        <SelectItem value="yes">Yes</SelectItem>
                      </SelectContent>
                    </Select>
                  </CompactField>
                  <CompactField label="Tax">
                    <Input
                      className={cn(inputClass, "w-20")}
                      value={row.igst}
                      onChange={(event) => updateCharge(row.id, { igst: event.target.value })}
                    />
                  </CompactField>
                  <CompactField label="Item Total">
                    <Input readOnly className={cn(inputClass, "w-24")} value={itemTotal.toFixed(2)} />
                  </CompactField>
                </div>
              );
            })}
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    {["Description", "Rate", "Amount", "Fuel Apply", "Fuel Amt", "TaxApply", "Tax On Fuel", "IGST", "SGST", "CGST", "Total"].map((head) => (
                      <th key={head} className="px-3 py-2 text-left text-xs font-semibold">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {charges.map((row) => {
                    const total = parseNum(row.amount) + parseNum(row.fuelAmt) + parseNum(row.igst) + parseNum(row.sgst) + parseNum(row.cgst);
                    return (
                      <tr key={row.id} className="border-t">
                        <td className="px-3 py-2">{row.description}</td>
                        <td className="px-3 py-2">{row.amount || "0.00"}</td>
                        <td className="px-3 py-2">{row.amount || "0.00"}</td>
                        <td className="px-3 py-2">{row.fuelApply === "yes" ? "Yes" : "No"}</td>
                        <td className="px-3 py-2">{row.fuelAmt}</td>
                        <td className="px-3 py-2">{row.taxApply === "yes" ? "Yes" : "No"}</td>
                        <td className="px-3 py-2">{row.taxOnFuel}</td>
                        <td className="px-3 py-2">{row.igst}</td>
                        <td className="px-3 py-2">{row.sgst}</td>
                        <td className="px-3 py-2">{row.cgst}</td>
                        <td className="px-3 py-2">{total.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="shipment" className={cn(bookingSectionClass, "lg:col-span-3")}>
          <AccordionTrigger className={bookingTriggerClass}>{navyPill("Shipment Details")}</AccordionTrigger>
          <AccordionContent className="px-4 pb-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                control={form.control}
                name="paymentMode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Payment Type *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className={inputClass} data-testid="select-wf-payment-type">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="credit">Credit</SelectItem>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="upi">UPI</SelectItem>
                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="channelOrderId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Reference No.</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={clientId || field.value || ""}
                        readOnly
                        className={inputClass}
                        data-testid="input-wf-reference"
                        title="World First Reference No. is the API login ID"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="contentDescription"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Content</FormLabel>
                    <FormControl>
                      <Input {...field} className={inputClass} data-testid="input-wf-content" />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="shipmentInstruction"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-[11px] text-muted-foreground">Instruction</FormLabel>
                    <FormControl>
                      <Textarea {...field} className="min-h-9 resize-none" data-testid="input-wf-instruction" />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-1 rounded-md border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
              <span>AWB UserID: {clientId || "—"}</span>
              <span>POD UserID:</span>
              <span>Manifest No: 0</span>
              <span>Invoice No: {invoiceNumber || ""}</span>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      </div>

      </div>

      <OrderSummaryCard
        className="hidden xl:block"
        partnerKey="world-first"
        partnerName="World First"
        rows={[
          { label: "Shipment Type", value: destinationStation ? `International · ${destinationStation.name}` : "International" },
          { label: "Service", value: partnerService || "—" },
          { label: "Product", value: partnerProduct || "—" },
          { label: "Destination", value: destinationCountry || destinationCode || "—" },
          { label: "Packages", value: numberOfPieces || 1 },
          { label: "Actual Weight", value: `${totalActual.toFixed(3)} kg` },
          { label: "Volumetric Weight", value: `${totalVol.toFixed(3)} kg` },
          { label: "Chargeable Weight", value: `${chargeWeight.toFixed(3)} kg`, strong: true },
        ]}
        amount={`₹${Math.round(selectedRate?.grandTotal ?? chargeTotal).toLocaleString("en-IN")}`}
        submit={
          <>
            <SummarySubmitButton
              disabled={!canSubmit}
              submitting={submitting}
              label={submitLabel}
              pendingLabel={submitPendingLabel}
              testId="button-create-booking-summary"
            />
            {!canSubmit ? (
              <p className="text-center text-xs text-muted-foreground">Fill every required field to enable booking.</p>
            ) : null}
          </>
        }
      />

      <div
        className="fixed bottom-0 right-0 z-40 border-t bg-background px-4 py-3 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] md:px-6 xl:hidden"
        style={{ left: footerLeft }}
      >
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!canSubmit ? (
            <p className="mr-auto text-xs text-muted-foreground">Fill every required field to enable booking.</p>
          ) : null}
          <Button type="submit" disabled={!canSubmit || submitting} data-testid="button-create-booking">
            {submitting ? submitPendingLabel : submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
