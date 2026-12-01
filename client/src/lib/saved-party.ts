import type { UseFormReturn } from "react-hook-form";
import type { Customer } from "@shared/schema";
import type { HubBookingFormData } from "@/components/bookings/hub-booking-schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { findWorldFirstMaster, isWorldFirstCountryCode, WORLD_FIRST_DESTINATIONS } from "@shared/world-first-masters";

export type SavedPartyPayload = {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstNumber?: string;
};

export function partyDigits(value?: string | null) {
  return (value || "").replace(/\D/g, "").slice(-10);
}

export function partyPayloadFromForm(
  values: HubBookingFormData,
  party: "sender" | "receiver",
): SavedPartyPayload | null {
  const name = (party === "sender" ? values.senderName : values.receiverName || "").trim();
  const phone = party === "sender" ? values.senderPhone : values.receiverPhone;
  const digits = partyDigits(phone);
  if (!name || digits.length < 10) return null;
  const address = (party === "sender" ? values.senderAddress : values.receiverAddress || "").trim();
  const pincode = (party === "sender" ? values.senderPincode : values.receiverPincode || "").trim();
  if (!address && !pincode) return null;
  const email = (party === "sender" ? values.senderEmail : values.receiverEmail || "").trim();
  const gstNumber = (
    party === "sender"
      ? values.senderDocumentNo || values.gstin
      : values.receiverDocumentNo
  )?.trim();
  return {
    name,
    phone: digits,
    email,
    address,
    city: (party === "sender" ? values.senderCity : values.receiverCity || "").trim(),
    state: (party === "sender" ? values.senderState : values.receiverState || "").trim(),
    pincode,
    gstNumber,
  };
}

function splitAddress(address?: string | null) {
  const text = (address || "").trim();
  if (!text) return { line1: "", line2: "" };
  const [line1, ...rest] = text.split(/\n+/);
  return { line1: line1.trim(), line2: rest.join(", ").trim() };
}

export function applySavedPartyToForm(
  form: UseFormReturn<HubBookingFormData>,
  party: "sender" | "receiver",
  customer: Customer,
  options?: { worldFirstConsignee?: boolean },
) {
  const { line1, line2 } = splitAddress(customer.address);
  const dirty = { shouldDirty: true, shouldValidate: true } as const;
  if (party === "sender") {
    form.setValue("customerId", customer.id, dirty);
    form.setValue("senderName", customer.name, dirty);
    form.setValue("senderPhone", customer.phone, dirty);
    form.setValue("senderAddress", line1, dirty);
    if (line2) form.setValue("senderAddressLine2", line2, dirty);
    form.setValue("senderCity", customer.city || "", dirty);
    form.setValue("senderState", customer.state || "", dirty);
    form.setValue("senderPincode", customer.pincode || "", dirty);
    if (customer.email) form.setValue("senderEmail", customer.email, dirty);
    if (!form.getValues("senderContactName")) {
      form.setValue("senderContactName", customer.name, dirty);
    }
    if (customer.gstNumber) {
      form.setValue("senderDocumentNo", customer.gstNumber, dirty);
      form.setValue("gstin", customer.gstNumber, dirty);
    }
    if (customer.paymentType === "credit") {
      form.setValue("paymentMode", "credit", dirty);
    }
    return;
  }

  form.setValue("receiverName", customer.name, dirty);
  form.setValue("receiverPhone", customer.phone, dirty);
  form.setValue("receiverAddress", line1, dirty);
  if (line2) form.setValue("receiverAddressLine2", line2, dirty);
  form.setValue("receiverState", customer.state || "", dirty);
  form.setValue("receiverPincode", customer.pincode || "", dirty);
  if (customer.email) form.setValue("receiverEmail", customer.email, dirty);
  if (!form.getValues("receiverContactName")) {
    form.setValue("receiverContactName", customer.name, dirty);
  }
  if (customer.gstNumber) {
    form.setValue("receiverDocumentNo", customer.gstNumber, dirty);
  }

  form.setValue("receiverCity", customer.city || "", dirty);
  if (options?.worldFirstConsignee) {
    const destMatch = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, customer.city || "");
    if (destMatch && isWorldFirstCountryCode(destMatch.code) && !form.getValues("destinationCode")) {
      form.setValue("destinationCode", destMatch.code, dirty);
      form.setValue("destinationCountry", destMatch.name, dirty);
      form.setValue("receiverCountry", destMatch.name, dirty);
    }
  }
}

export async function upsertSavedParty(payload: SavedPartyPayload): Promise<Customer> {
  const res = await apiRequest("POST", "/api/customers/upsert", payload);
  const saved = (await res.json()) as Customer;
  await queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
  return saved;
}

export async function persistBookingParties(
  values: HubBookingFormData,
  options?: { skipSender?: boolean },
): Promise<string | undefined> {
  let customerId = values.customerId || undefined;
  if (!options?.skipSender) {
    const sender = partyPayloadFromForm(values, "sender");
    if (sender) {
      const saved = await upsertSavedParty(sender);
      customerId = saved.id;
    }
  }
  const receiver = partyPayloadFromForm(values, "receiver");
  if (receiver) {
    await upsertSavedParty(receiver);
  }
  return customerId;
}
