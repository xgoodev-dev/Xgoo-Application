import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2, Loader2, Pencil, Search, User, UserPlus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import type { Customer, ShipmentWithRelations } from "@shared/schema";

/**
 * Two Hub customers on a shipment (XGoo is the courier service provider, not a party):
 * - shipper (From) → shipments.booked_by_customer_id — who asked us to move the parcel
 * - consignee (To) → shipments.receiver_customer_id — who receives it
 * Individual vs business is customers.customer_type. Linking never rewrites pickup/AWB amounts.
 */

export type ShipmentPartyRole = "shipper" | "consignee";

type CustomerType = "walk_in" | "business";

const digitsOnly = (value: string) => value.replace(/\D/g, "");

const PARTY_COPY: Record<
  ShipmentPartyRole,
  { noun: string; column: string; emptyHint: string; dialogHint: string }
> = {
  shipper: {
    noun: "From",
    column: "From",
    emptyHint: "Add who is sending",
    dialogHint:
      "Who asked XGoo to move this parcel (the shipper). XGoo is the courier — not the sender.",
  },
  consignee: {
    noun: "To",
    column: "To",
    emptyHint: "Add who receives",
    dialogHint: "Who receives this parcel (the consignee). Saved separately from the shipper.",
  },
};

export function CustomerTypeBadge({ type, className }: { type?: string | null; className?: string }) {
  const business = type === "business";
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 px-1.5 py-0 text-[10px] font-medium",
        business ? "border-primary/40 bg-primary/5 text-primary" : "text-muted-foreground",
        className,
      )}
    >
      {business ? <Building2 className="h-3 w-3" /> : <User className="h-3 w-3" />}
      {business ? "Business" : "Individual"}
    </Badge>
  );
}

function invalidateAfterChange(shipmentId: string) {
  // Exact keys only, so label probes etc. under ["/api/shipments", id, ...] are not refetched.
  queryClient.invalidateQueries({ queryKey: ["/api/shipments"], exact: true });
  queryClient.invalidateQueries({ queryKey: ["/api/shipments", shipmentId], exact: true });
  queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
  queryClient.invalidateQueries({ queryKey: ["/api/customers/shipment-counts"] });
}

export function useSetShipmentCustomer(
  shipmentId: string,
  role: ShipmentPartyRole = "shipper",
  onDone?: () => void,
) {
  const { toast } = useToast();
  const label = PARTY_COPY[role].noun;
  return useMutation({
    mutationFn: async (
      body:
        | { customerId: string | null }
        | {
            customer: {
              name: string;
              phone: string;
              customerType: CustomerType;
              gstNumber?: string;
              address?: string;
              city?: string;
              state?: string;
              pincode?: string;
            };
          },
    ) => {
      const res = await apiRequest("PATCH", `/api/shipments/${shipmentId}/customer`, {
        role,
        ...body,
      });
      return (await res.json()) as ShipmentWithRelations;
    },
    onSuccess: (updated) => {
      invalidateAfterChange(shipmentId);
      const party = role === "consignee" ? updated.receiverCustomer : updated.bookedByCustomer;
      toast({
        title: party ? `${label} saved` : `${label} removed`,
        description: party
          ? `${party.name} is the ${label.toLowerCase()} on ${updated.bookingNumber}.`
          : `${updated.bookingNumber} has no ${label.toLowerCase()} customer now.`,
      });
      onDone?.();
    },
    onError: (error: Error) => {
      toast({ title: `Couldn't save ${label.toLowerCase()}`, description: error.message, variant: "destructive" });
    },
  });
}

/** One line for a customer's saved address, or "" when none is saved. */
export function customerAddressLine(c: Pick<Customer, "address" | "city" | "state" | "pincode"> | null | undefined) {
  if (!c) return "";
  const place = [c.city, c.state].filter(Boolean).join(", ");
  const placeWithPin = [place, c.pincode].filter(Boolean).join(" ");
  return [c.address, placeWithPin].filter(Boolean).join(", ");
}

type DialogMode = "search" | "create" | "edit";

type ShipmentPartyFields = Pick<
  ShipmentWithRelations,
  | "id"
  | "bookingNumber"
  | "bookedByCustomer"
  | "receiverCustomer"
  | "senderName"
  | "senderPhone"
  | "senderAddress"
  | "senderCity"
  | "senderState"
  | "senderPincode"
  | "receiverName"
  | "receiverPhone"
  | "receiverAddress"
  | "receiverCity"
  | "receiverState"
  | "receiverPincode"
>;

function bookingPartyFromShipment(shipment: ShipmentPartyFields, role: ShipmentPartyRole) {
  if (role === "consignee") {
    return {
      name: shipment.receiverName?.trim() || "",
      phone: shipment.receiverPhone || "",
      address: shipment.receiverAddress || "",
      city: shipment.receiverCity || "",
      state: shipment.receiverState || "",
      pincode: shipment.receiverPincode || "",
    };
  }
  return {
    name: shipment.senderName?.trim() || "",
    phone: shipment.senderPhone || "",
    address: shipment.senderAddress || "",
    city: shipment.senderCity || "",
    state: shipment.senderState || "",
    pincode: shipment.senderPincode || "",
  };
}

export function ShipmentCustomerDialog({
  shipment,
  open,
  onOpenChange,
  initialMode = "search",
  role = "shipper",
}: {
  shipment: ShipmentPartyFields;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "edit" opens straight into editing the assigned customer's details. */
  initialMode?: "search" | "edit";
  role?: ShipmentPartyRole;
}) {
  const { toast } = useToast();
  const copy = PARTY_COPY[role];
  const [mode, setMode] = useState<DialogMode>("search");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [customerType, setCustomerType] = useState<CustomerType>("walk_in");
  const [gstNumber, setGstNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");

  const current =
    role === "consignee" ? shipment.receiverCustomer ?? null : shipment.bookedByCustomer ?? null;
  const bookingParty = bookingPartyFromShipment(shipment, role);
  const bookingPhone = digitsOnly(bookingParty.phone).slice(-10);
  const bookingPhoneOk = bookingPhone.length === 10 && !/^0+$/.test(bookingPhone);

  const fillForm = (c?: Customer | null) => {
    setName(c?.name ?? "");
    setPhone(c?.phone ?? "");
    setCustomerType(c?.customerType === "business" ? "business" : "walk_in");
    setGstNumber(c?.gstNumber ?? "");
    setAddress(c?.address ?? "");
    setCity(c?.city ?? "");
    setStateName(c?.state ?? "");
    setPincode(c?.pincode ?? "");
  };

  const startEdit = () => {
    fillForm(current);
    setMode("edit");
  };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    if (initialMode === "edit" && current) {
      startEdit();
    } else {
      fillForm(null);
      setMode("search");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, role]);

  // Edit the assigned customer's own record (name, phone, type, GST, address).
  const updateCustomer = useMutation({
    mutationFn: async () => {
      const id = current?.id;
      if (!id) throw new Error(`No ${copy.noun.toLowerCase()} customer on this shipment`);
      const res = await apiRequest("PATCH", `/api/customers/${id}`, {
        name: name.trim(),
        phone: digitsOnly(phone).slice(-10),
        customerType,
        gstNumber: customerType === "business" ? gstNumber.trim().toUpperCase() : "",
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
      });
      return (await res.json()) as Customer;
    },
    onSuccess: (c) => {
      invalidateAfterChange(shipment.id);
      toast({ title: `${copy.noun} updated`, description: `${c.name}'s details are saved.` });
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast({ title: `Couldn't update ${copy.noun.toLowerCase()}`, description: error.message, variant: "destructive" });
    },
  });

  const { data: customers, isLoading } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
    enabled: open,
  });

  const save = useSetShipmentCustomer(shipment.id, role, () => onOpenChange(false));

  const matches = useMemo(() => {
    const list = customers ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, 8);
    const qDigits = digitsOnly(q);
    return list
      .filter((c) => {
        if (c.name.toLowerCase().includes(q)) return true;
        return qDigits.length >= 3 && digitsOnly(c.phone).includes(qDigits);
      })
      .slice(0, 8);
  }, [customers, query]);

  const startCreate = () => {
    const q = query.trim();
    const qDigits = digitsOnly(q);
    if (qDigits.length >= 6 && qDigits.length === q.replace(/[\s+-]/g, "").length) {
      setPhone(qDigits.slice(-10));
    } else if (q) {
      setName(q);
    }
    setMode("create");
  };

  const fillFromBooking = () => {
    setName(bookingParty.name);
    setPhone(bookingPhoneOk ? bookingPhone : digitsOnly(bookingParty.phone));
    setCustomerType("walk_in");
    setGstNumber("");
    setAddress(bookingParty.address);
    setCity(bookingParty.city);
    setStateName(bookingParty.state);
    setPincode(bookingParty.pincode);
  };

  const matchedBookingCustomer = bookingPhoneOk
    ? (customers ?? []).find((c) => digitsOnly(c.phone).slice(-10) === bookingPhone)
    : undefined;

  /** Most To (and From) links should reuse the name/phone already on the booking. */
  const useBookingParty = () => {
    if (matchedBookingCustomer) {
      save.mutate({ customerId: matchedBookingCustomer.id });
      return;
    }
    if (bookingParty.name && bookingPhoneOk) {
      save.mutate({
        customer: {
          name: bookingParty.name,
          phone: bookingPhone,
          customerType: "walk_in",
          ...(bookingParty.address.trim() ? { address: bookingParty.address.trim() } : {}),
          ...(bookingParty.city.trim() ? { city: bookingParty.city.trim() } : {}),
          ...(bookingParty.state.trim() ? { state: bookingParty.state.trim() } : {}),
          ...(bookingParty.pincode.trim() ? { pincode: bookingParty.pincode.trim() } : {}),
        },
      });
      return;
    }
    fillFromBooking();
    setMode("create");
  };

  const phoneDigits = digitsOnly(phone);
  const phoneValid = phoneDigits.length >= 10;
  const existingByPhone = phoneValid
    ? (customers ?? []).find(
        (c) => digitsOnly(c.phone).slice(-10) === phoneDigits.slice(-10) && !(mode === "edit" && c.id === current?.id),
      )
    : undefined;
  const busy = save.isPending || updateCustomer.isPending;
  const canSubmit = name.trim().length > 0 && phoneValid && !busy;
  const showBookingShortcut = !current && Boolean(bookingParty.name);
  const title =
    mode === "edit"
      ? `Edit ${copy.noun.toLowerCase()}`
      : current
        ? `Change ${copy.noun.toLowerCase()}`
        : `Add ${copy.noun.toLowerCase()}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="dialog-shipment-customer">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? "Changes are saved to this customer's record and show on all their shipments."
              : `${copy.dialogHint} Booking ${shipment.bookingNumber}.`}
          </DialogDescription>
        </DialogHeader>

        {mode === "search" ? (
          <div className="space-y-3">
            {showBookingShortcut ? (
              <button
                type="button"
                disabled={busy}
                onClick={useBookingParty}
                className="w-full rounded-md border border-primary/30 bg-primary/5 px-3 py-3 text-left hover:bg-primary/10 disabled:opacity-60"
                data-testid="button-use-booking-party"
              >
                <span className="text-xs font-medium text-primary">On this booking</span>
                <span className="mt-0.5 block truncate font-medium text-foreground">{bookingParty.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {[bookingPhoneOk ? bookingPhone : bookingParty.phone || null, bookingParty.city || null]
                    .filter(Boolean)
                    .join(" · ") || "No phone on booking"}
                  {matchedBookingCustomer ? ` · already in customers` : ""}
                </span>
                <span className="mt-1.5 inline-flex items-center text-xs font-medium text-primary">
                  {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  {bookingPhoneOk
                    ? `Use as ${copy.noun.toLowerCase()}`
                    : `Continue with this ${copy.noun.toLowerCase()}…`}
                </span>
              </button>
            ) : null}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by phone or name"
                className="pl-9"
                data-testid="input-customer-search"
              />
            </div>
            <div className="max-h-72 overflow-y-auto rounded-md border border-border">
              {isLoading ? (
                <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading customers…
                </div>
              ) : matches.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  {query.trim() ? "No customer matches that." : "No customers yet."}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {matches.map((c) => {
                    const selected = current?.id === c.id;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          disabled={save.isPending}
                          onClick={() => save.mutate({ customerId: c.id })}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/60 disabled:opacity-60",
                            selected && "bg-primary/5",
                          )}
                          data-testid={`option-customer-${c.id}`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.name}</span>
                            <span className="block text-xs text-muted-foreground">{c.phone}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            {selected ? <span className="text-xs text-primary">Current</span> : null}
                            <CustomerTypeBadge type={c.customerType} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={startCreate}
              data-testid="button-new-customer"
            >
              <UserPlus className="mr-2 h-4 w-4" />
              New {copy.noun.toLowerCase()}
              {query.trim() ? ` “${query.trim()}”` : ""}
            </Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canSubmit) return;
              if (mode === "edit") {
                updateCustomer.mutate();
                return;
              }
              save.mutate({
                customer: {
                  name: name.trim(),
                  phone: phoneDigits.slice(-10),
                  customerType,
                  ...(customerType === "business" && gstNumber.trim() ? { gstNumber: gstNumber.trim() } : {}),
                  ...(address.trim() ? { address: address.trim() } : {}),
                  ...(city.trim() ? { city: city.trim() } : {}),
                  ...(stateName.trim() ? { state: stateName.trim() } : {}),
                  ...(pincode.trim() ? { pincode: pincode.trim() } : {}),
                },
              });
            }}
          >
            <div className="space-y-1.5">
              <Label>Type</Label>
              <ToggleGroup
                type="single"
                variant="outline"
                value={customerType}
                onValueChange={(v) => v && setCustomerType(v as CustomerType)}
                className="justify-start"
              >
                <ToggleGroupItem value="walk_in" data-testid="toggle-customer-individual">
                  <User className="mr-1.5 h-4 w-4" /> Individual
                </ToggleGroupItem>
                <ToggleGroupItem value="business" data-testid="toggle-customer-business">
                  <Building2 className="mr-1.5 h-4 w-4" /> Business
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shipment-customer-name">{customerType === "business" ? "Business name" : "Name"}</Label>
              <Input
                id="shipment-customer-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="input-customer-name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shipment-customer-phone">Phone</Label>
              <Input
                id="shipment-customer-phone"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                data-testid="input-customer-phone"
              />
              {existingByPhone && mode === "edit" ? (
                <p className="text-xs text-destructive">
                  {existingByPhone.name} already has this number.
                </p>
              ) : existingByPhone ? (
                <p className="text-xs text-muted-foreground">
                  This number belongs to <span className="font-medium text-foreground">{existingByPhone.name}</span>.
                  Saving links that existing customer.{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => save.mutate({ customerId: existingByPhone.id })}
                  >
                    Use {existingByPhone.name}
                  </button>
                </p>
              ) : null}
            </div>
            {customerType === "business" ? (
              <div className="space-y-1.5">
                <Label htmlFor="shipment-customer-gst">GST number (optional)</Label>
                <Input
                  id="shipment-customer-gst"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  maxLength={20}
                  data-testid="input-customer-gst"
                />
                <p className="text-xs text-muted-foreground">
                  Saved as a business customer, so all its shipments are tracked together.
                </p>
              </div>
            ) : null}
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-medium">
                Address <span className="font-normal text-muted-foreground">(optional)</span>
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="shipment-customer-address">Address</Label>
                <Textarea
                  id="shipment-customer-address"
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House / street / area"
                  data-testid="input-customer-address"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="shipment-customer-city">City</Label>
                  <Input
                    id="shipment-customer-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    maxLength={100}
                    data-testid="input-customer-city"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="shipment-customer-state">State</Label>
                  <Input
                    id="shipment-customer-state"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    maxLength={100}
                    data-testid="input-customer-state"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="shipment-customer-pincode">Pincode</Label>
                  <Input
                    id="shipment-customer-pincode"
                    inputMode="numeric"
                    value={pincode}
                    onChange={(e) => setPincode(digitsOnly(e.target.value).slice(0, 6))}
                    data-testid="input-customer-pincode"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              {mode === "edit" ? (
                <Button type="button" variant="ghost" onClick={() => setMode("search")}>
                  Pick another customer
                </Button>
              ) : (
                <Button type="button" variant="ghost" onClick={() => setMode("search")}>
                  Back to search
                </Button>
              )}
              <Button type="submit" disabled={!canSubmit} data-testid="button-save-customer">
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {mode === "edit" ? "Save changes" : `Save ${copy.noun.toLowerCase()}`}
              </Button>
            </DialogFooter>
          </form>
        )}

        {mode === "search" && current ? (
          <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={startEdit}
              data-testid="button-edit-customer-details"
            >
              <Pencil className="mr-1.5 h-4 w-4" /> Edit {current.name}'s details
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={save.isPending}
              onClick={() => save.mutate({ customerId: null })}
              data-testid="button-remove-customer"
            >
              <X className="mr-1.5 h-4 w-4" /> Remove {copy.noun.toLowerCase()}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Compact cell for tables and mobile cards: From (shipper) or To (consignee). */
export function ShipmentCustomerCell({
  shipment,
  className,
  role = "shipper",
}: {
  shipment: ShipmentPartyFields;
  className?: string;
  role?: ShipmentPartyRole;
}) {
  const [open, setOpen] = useState(false);
  const copy = PARTY_COPY[role];
  const c = role === "consignee" ? shipment.receiverCustomer : shipment.bookedByCustomer;
  const fallbackName = role === "consignee" ? shipment.receiverName : shipment.senderName;
  const fallbackCity = role === "consignee" ? shipment.receiverCity : shipment.senderCity;
  return (
    <div className={className} onClick={(e) => e.stopPropagation()}>
      {c ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group block max-w-[11rem] text-left"
          title={`Change ${copy.noun.toLowerCase()}`}
          data-testid={`button-${role}-${shipment.id}`}
        >
          <span className="block truncate font-medium group-hover:text-primary">{c.name}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            {c.phone}
            {c.customerType === "business" ? <CustomerTypeBadge type="business" /> : null}
          </span>
        </button>
      ) : (
        <div className="space-y-1">
          {fallbackName ? (
            <div>
              <div className="truncate text-sm font-medium">{fallbackName}</div>
              <div className="text-xs text-muted-foreground">{fallbackCity || "—"}</div>
            </div>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
            onClick={() => setOpen(true)}
            data-testid={`button-add-${role}-${shipment.id}`}
          >
            <UserPlus className="mr-1 h-3.5 w-3.5" /> {copy.emptyHint}
          </Button>
        </div>
      )}
      <ShipmentCustomerDialog shipment={shipment} open={open} onOpenChange={setOpen} role={role} />
    </div>
  );
}
