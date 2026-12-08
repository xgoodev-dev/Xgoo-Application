import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronLeft,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Pencil,
  ShieldCheck,
  Store,
  Truck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { getStoredReferralCode } from "@/lib/referral";
import { useSavedAddresses } from "@/components/customer/SavedAddresses";
import type { SavedAddressSuggestion } from "@/components/maps/GooglePlacesAutocomplete";
import {
  DEFAULT_PICKUP_SETTINGS,
  enabledPickupSlots,
  mergePickupSettings,
  type PickupSettings,
} from "@shared/pickup-settings";
import {
  IN_STORE_RADIUS_M,
  distanceMeters,
  formatDistance,
  type LinkCollectionMode,
  type LinkSenderType,
} from "@shared/link-booking";
import { BookingStatusView } from "./BookingStatusView";
import { PlacePicker, PlacePickerDialog } from "./PlacePicker";
import { useLiveLocation, type PlacePoint } from "./use-live-location";

export type LinkBookingUser = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  accountType?: "individual" | "business" | null;
};

export type LinkBookingStore = {
  id: string;
  name: string;
  address: string | null;
  phone?: string | null;
  lat: number | null;
  lng: number | null;
};

type HubInfo = {
  id: string;
  name: string;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  phone?: string | null;
  lat?: string | null;
  lng?: string | null;
};

type Step = "sender" | "mode" | "route" | "parcel" | "review";

const STEPS: Array<{ id: Step; label: string }> = [
  { id: "sender", label: "You" },
  { id: "mode", label: "Drop-in or pickup" },
  { id: "route", label: "From & To" },
  { id: "parcel", label: "Parcel" },
  { id: "review", label: "Review" },
];

type Draft = {
  step: Step;
  senderType: LinkSenderType;
  name: string;
  companyName: string;
  gstNumber: string;
  phone: string;
  mode: LinkCollectionMode | null;
  storeId: string | null;
  pickup: PlacePoint | null;
  pickupLine2: string;
  pickupDate: string;
  pickupSlot: string;
  receiverName: string;
  receiverPhone: string;
  receiver: PlacePoint | null;
  receiverLine2: string;
  receiverPincode: string;
  international: boolean;
  weight: string;
  pieces: string;
  contents: string;
  declaredValue: string;
  serviceType: "surface" | "air";
};

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayLabel(offset: number) {
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
}

function emptyDraft(user?: LinkBookingUser | null): Draft {
  return {
    step: "sender",
    senderType: "individual",
    name: user?.name || "",
    companyName: "",
    gstNumber: "",
    phone: user?.phone || "",
    mode: null,
    storeId: null,
    pickup: null,
    pickupLine2: "",
    pickupDate: isoDate(0),
    pickupSlot: "",
    receiverName: "",
    receiverPhone: "",
    receiver: null,
    receiverLine2: "",
    receiverPincode: "",
    international: false,
    weight: "",
    pieces: "1",
    contents: "",
    declaredValue: "",
    serviceType: "surface",
  };
}

function draftKey(slug: string) {
  return `xgoo_link_booking_draft_${slug}`;
}

function loadDraft(slug: string, user?: LinkBookingUser | null): Draft {
  const base = emptyDraft(user);
  try {
    const raw = sessionStorage.getItem(draftKey(slug));
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<Draft>;
    const merged = { ...base, ...saved };
    if (!merged.pickupDate || merged.pickupDate < isoDate(0)) merged.pickupDate = isoDate(0);
    return merged;
  } catch {
    return base;
  }
}

const digits10 = (value: string) => value.replace(/\D/g, "").slice(-10);
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-zinc-800">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] text-zinc-500">{hint}</span> : null}
    </label>
  );
}

function Section({ title, icon: Icon, children, action }: {
  title: string;
  icon: typeof User;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <Icon className="h-4 w-4 text-primary" /> {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function ChoiceCard({
  selected,
  onClick,
  icon: Icon,
  title,
  body,
  badge,
  testId,
}: {
  selected: boolean;
  onClick: () => void;
  icon: typeof User;
  title: string;
  body: string;
  badge?: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-2xl border px-4 py-4 text-left transition-colors",
        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-zinc-200 bg-white hover:border-zinc-300",
      )}
      data-testid={testId}
    >
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
          selected ? "bg-primary text-primary-foreground" : "bg-zinc-100 text-zinc-600",
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900">
          {title}
          {badge ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{badge}</span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-zinc-600">{body}</span>
      </span>
      {selected ? <Check className="h-5 w-5 shrink-0 text-primary" /> : null}
    </button>
  );
}

async function postJson<T>(url: string, body: unknown, token?: string | null): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-customer-token": token } : {}),
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const result = json as { message?: string; errors?: Array<{ path?: unknown[]; message?: string }> };
    const detail = result.errors?.map((e) => e.message).filter(Boolean).join(", ");
    throw new Error(detail || result.message || "Something went wrong. Try again.");
  }
  return json as T;
}

/**
 * Customer booking link: counter QR, shared /book link, XGoo Go web.
 * Location is read on open; then You (type + details + WhatsApp OTP) → Drop-in or pickup →
 * From & To → Parcel → Review. Every fact is asked once.
 */
export function LinkBookingFlow({
  slug,
  hub,
  token,
  user,
  onAuthenticated,
  onOpenBookings,
}: {
  slug: string;
  hub?: HubInfo | null;
  token?: string | null;
  user?: LinkBookingUser | null;
  onAuthenticated: (user: LinkBookingUser, token: string) => void;
  onOpenBookings?: () => void;
}) {
  const { toast } = useToast();
  const location = useLiveLocation();
  const [draft, setDraft] = useState<Draft>(() => loadDraft(slug, user));
  const [returnToReview, setReturnToReview] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [otpSent, setOtpSent] = useState<{ purpose: "login" | "register"; phone: string } | null>(null);
  const [otp, setOtp] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bookedId, setBookedId] = useState<string | null>(null);
  const modeTouched = useRef(Boolean(draft.mode));
  const pickupSeeded = useRef(Boolean(draft.pickup));

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const step = draft.step;
  const goTo = (next: Step) => {
    setDraft((d) => ({ ...d, step: next }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey(slug), JSON.stringify(draft));
    } catch {
      // storage full or blocked — draft just won't survive a reload
    }
  }, [draft, slug]);

  // Signed in: phone is verified already; name comes from the account unless typed.
  useEffect(() => {
    if (!user) return;
    setDraft((d) => ({
      ...d,
      phone: user.phone || d.phone,
      name: d.name || user.name || "",
    }));
  }, [user]);

  const verified = Boolean(token && user);
  const verifiedPhone = verified ? digits10(user?.phone || "") : "";

  // A restored draft never skips the number check (e.g. after sign-out or on a new device).
  useEffect(() => {
    if (!verified && draft.step !== "sender") setDraft((d) => ({ ...d, step: "sender" }));
  }, [verified, draft.step]);

  const pickupSettingsQuery = useQuery<PickupSettings>({
    queryKey: ["/api/public/office", slug, "pickup-settings"],
    queryFn: async () => {
      const res = await fetch(`/api/public/office/${encodeURIComponent(slug)}/pickup-settings`);
      if (!res.ok) return DEFAULT_PICKUP_SETTINGS;
      return mergePickupSettings(await res.json());
    },
    staleTime: 5 * 60 * 1000,
  });
  const slots = enabledPickupSlots(pickupSettingsQuery.data || DEFAULT_PICKUP_SETTINGS);
  useEffect(() => {
    if (!slots.length) return;
    if (!slots.some((slot) => slot.value === draft.pickupSlot)) set("pickupSlot", slots[0].value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.map((s) => s.value).join("|")]);

  const storesQuery = useQuery<LinkBookingStore[]>({
    queryKey: ["/api/public/office", slug, "link-booking/stores"],
    queryFn: async () => {
      const res = await fetch(`/api/public/office/${encodeURIComponent(slug)}/link-booking/stores`);
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const hubStore: LinkBookingStore | null = hub
    ? {
        id: hub.id,
        name: hub.name,
        address: [hub.address, hub.city, hub.pincode].filter(Boolean).join(", ") || null,
        phone: hub.phone,
        lat: hub.lat ? Number(hub.lat) : null,
        lng: hub.lng ? Number(hub.lng) : null,
      }
    : null;

  const here = location.point;
  const storesByDistance = useMemo(() => {
    const list = hubStore ? [hubStore] : storesQuery.data || [];
    return list
      .map((store) => ({
        store,
        distance:
          here && store.lat !== null && store.lng !== null
            ? distanceMeters({ lat: here.lat, lng: here.lng }, { lat: store.lat, lng: store.lng })
            : null,
      }))
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hubStore?.id, storesQuery.data, here?.lat, here?.lng]);

  const nearest = storesByDistance[0] ?? null;
  const atStore = Boolean(nearest?.distance !== null && nearest?.distance !== undefined && nearest.distance <= IN_STORE_RADIUS_M);
  const chosenStore =
    storesByDistance.find((entry) => entry.store.id === draft.storeId)?.store || nearest?.store || null;
  const chosenStoreDistance =
    storesByDistance.find((entry) => entry.store.id === chosenStore?.id)?.distance ?? null;

  // Suggest drop-in when the customer is standing in a store, otherwise doorstep pickup.
  useEffect(() => {
    if (modeTouched.current) return;
    if (location.status === "locating") return;
    setDraft((d) => ({ ...d, mode: atStore ? "store_drop" : "doorstep_pickup" }));
  }, [atStore, location.status]);

  // Doorstep pickup starts from where the customer is, unless they already set an address.
  useEffect(() => {
    if (pickupSeeded.current || !here || !here.address) return;
    if (atStore) return;
    pickupSeeded.current = true;
    setDraft((d) => (d.pickup ? d : { ...d, pickup: here }));
  }, [here, atStore]);

  const { data: savedAddresses = [] } = useSavedAddresses(token);
  const toSuggestions = (type: "sender" | "receiver"): SavedAddressSuggestion[] =>
    savedAddresses
      .filter((item) => item.addressType === type)
      .map((item) => ({
        id: item.id,
        label: item.label || (type === "sender" ? "Pickup" : "Delivery"),
        address: item.address,
        city: item.city || undefined,
        state: item.state || undefined,
        pincode: item.pincode || undefined,
        lat: item.lat ? parseFloat(item.lat) : undefined,
        lng: item.lng ? parseFloat(item.lng) : undefined,
        name: item.name || undefined,
        phone: item.phone || undefined,
        isDefault: Boolean(item.isDefault),
      }));
  const fromSaved = (item: SavedAddressSuggestion): PlacePoint | null =>
    item.lat !== undefined && item.lng !== undefined
      ? {
          lat: item.lat,
          lng: item.lng,
          label: item.label,
          address: item.address,
          city: item.city || "",
          state: item.state || "",
          pincode: item.pincode || "",
        }
      : null;

  // ---------- Step 1: you ----------
  const phoneDigits = digits10(draft.phone);
  const nameOk =
    draft.senderType === "business"
      ? draft.companyName.trim().length > 1 && draft.name.trim().length > 0
      : draft.name.trim().length > 0;
  const gstOk = !draft.gstNumber.trim() || GSTIN_RE.test(draft.gstNumber.trim().toUpperCase());
  const phoneMatchesAccount = verified && phoneDigits === verifiedPhone;

  async function sendOtp() {
    if (phoneDigits.length !== 10) {
      toast({ title: "Enter your 10-digit mobile number", variant: "destructive" });
      return;
    }
    setOtpBusy(true);
    try {
      const result = await postJson<{ purpose?: "login" | "register"; debugOtp?: string; channel?: string }>(
        `/api/public/office/${encodeURIComponent(slug)}/customer/otp/send`,
        { phone: phoneDigits, purpose: "auto" },
      );
      setOtpSent({ purpose: result.purpose === "register" ? "register" : "login", phone: phoneDigits });
      setOtp("");
      toast({
        title: result.channel === "dummy" ? "Test mode" : "Code sent on WhatsApp",
        description: result.debugOtp ? `Use ${result.debugOtp} to continue.` : `Check WhatsApp on ${phoneDigits}.`,
      });
    } catch (error) {
      toast({
        title: "Could not send the code",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyOtp() {
    if (!otpSent) return;
    if (otp.length !== 6) {
      toast({ title: "Enter the 6-digit code", variant: "destructive" });
      return;
    }
    setOtpBusy(true);
    try {
      const displayName =
        draft.senderType === "business" ? draft.name.trim() || draft.companyName.trim() : draft.name.trim();
      const result =
        otpSent.purpose === "login"
          ? await postJson<{ user: LinkBookingUser; token: string }>(
              `/api/public/office/${encodeURIComponent(slug)}/customer/login`,
              { phone: otpSent.phone, otp, accountType: "individual" },
            )
          : await postJson<{ user: LinkBookingUser; token: string }>(
              `/api/public/office/${encodeURIComponent(slug)}/customer/register`,
              { name: displayName || "XGoo customer", phone: otpSent.phone, otp, accountType: "individual" },
            );
      onAuthenticated(result.user, result.token);
      setOtpSent(null);
      setOtp("");
      toast({ title: "Number verified" });
    } catch (error) {
      toast({
        title: "Could not verify",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setOtpBusy(false);
    }
  }

  // ---------- navigation ----------
  function next() {
    if (step === "sender") {
      if (!nameOk) {
        toast({
          title: draft.senderType === "business" ? "Add the business and contact name" : "Add your name",
          variant: "destructive",
        });
        return;
      }
      if (!gstOk) {
        toast({ title: "GSTIN looks wrong", description: "Use the 15-character GSTIN, or leave it empty.", variant: "destructive" });
        return;
      }
      if (!phoneMatchesAccount) {
        toast({ title: "Verify your mobile number", description: "We send a code on WhatsApp.", variant: "destructive" });
        return;
      }
    }
    if (step === "mode") {
      if (!draft.mode) {
        toast({ title: "Choose drop-in or doorstep pickup", variant: "destructive" });
        return;
      }
      if (draft.mode === "store_drop" && !chosenStore) {
        toast({ title: "Pick the store you are dropping at", variant: "destructive" });
        return;
      }
    }
    if (step === "route") {
      if (draft.mode === "doorstep_pickup") {
        if (!draft.pickup) {
          toast({ title: "Set the pickup address", variant: "destructive" });
          return;
        }
        if (!draft.pickupLine2.trim()) {
          toast({ title: "Add flat / house / floor for pickup", variant: "destructive" });
          return;
        }
        if (!draft.pickupSlot) {
          toast({ title: "Pick a pickup time", variant: "destructive" });
          return;
        }
      }
      if (!draft.receiverName.trim()) {
        toast({ title: "Add the receiver's name", variant: "destructive" });
        return;
      }
      if (!draft.international && digits10(draft.receiverPhone).length !== 10) {
        toast({ title: "Add the receiver's 10-digit mobile", variant: "destructive" });
        return;
      }
      if (!draft.receiver) {
        toast({ title: "Set the To address", variant: "destructive" });
        return;
      }
      const pin = (draft.receiverPincode || draft.receiver.pincode || "").trim();
      if (!draft.international && !/^\d{6}$/.test(pin)) {
        toast({ title: "Add the 6-digit pincode for the To address", variant: "destructive" });
        return;
      }
    }
    if (step === "parcel") {
      const w = parseFloat(draft.weight);
      if (!Number.isFinite(w) || w <= 0) {
        toast({ title: "Add the approximate weight", variant: "destructive" });
        return;
      }
      if (!draft.contents.trim()) {
        toast({ title: "Say what is inside", variant: "destructive" });
        return;
      }
    }
    if (returnToReview) {
      setReturnToReview(false);
      goTo("review");
      return;
    }
    const index = STEPS.findIndex((s) => s.id === step);
    goTo(STEPS[Math.min(index + 1, STEPS.length - 1)].id);
  }

  function back() {
    if (returnToReview) {
      setReturnToReview(false);
      goTo("review");
      return;
    }
    const index = STEPS.findIndex((s) => s.id === step);
    if (index > 0) goTo(STEPS[index - 1].id);
  }

  function edit(target: Step) {
    setReturnToReview(true);
    goTo(target);
  }

  // ---------- submit ----------
  async function placeBooking() {
    if (!token) {
      goTo("sender");
      return;
    }
    const dropIn = draft.mode === "store_drop";
    const store = dropIn ? chosenStore : null;
    const pickup = draft.pickup;
    const receiver = draft.receiver!;
    const contact = draft.name.trim();
    const senderName = draft.senderType === "business" ? draft.companyName.trim() : contact;
    const senderAddress = dropIn
      ? store?.address || store?.name || "In-store drop-in"
      : [draft.pickupLine2.trim(), pickup?.address || pickup?.label].filter(Boolean).join(", ");
    const notes = [
      draft.senderType === "business" ? `Business booking. Contact: ${contact}` : null,
      draft.senderType === "business" && draft.gstNumber.trim() ? `GSTIN: ${draft.gstNumber.trim().toUpperCase()}` : null,
    ]
      .filter(Boolean)
      .join(" · ");

    setSubmitting(true);
    try {
      const result = await postJson<{ id: string; requestNumber: string }>(
        "/api/customer/bookings",
        {
          senderName,
          senderPhone: verifiedPhone,
          senderEmail: user?.email || "",
          senderAddress,
          senderCity: dropIn ? undefined : pickup?.city || undefined,
          senderState: dropIn ? undefined : pickup?.state || undefined,
          senderPincode: dropIn ? undefined : pickup?.pincode || undefined,
          receiverName: draft.receiverName.trim(),
          receiverPhone: digits10(draft.receiverPhone) || verifiedPhone,
          receiverAddress: [draft.receiverLine2.trim(), receiver.address || receiver.label].filter(Boolean).join(", "),
          receiverCity: receiver.city || undefined,
          receiverState: receiver.state || undefined,
          receiverPincode: (draft.receiverPincode || receiver.pincode || "").trim() || undefined,
          shipmentType: draft.international ? "international" : "domestic",
          destinationCountry: draft.international ? receiver.country || undefined : undefined,
          weight: draft.weight.trim(),
          numberOfPieces: Math.max(1, parseInt(draft.pieces, 10) || 1),
          contentDescription: draft.contents.trim(),
          declaredValue: draft.declaredValue.trim() || undefined,
          serviceType: draft.serviceType,
          notes: notes || undefined,
          pickupLat: dropIn ? null : pickup ? String(pickup.lat) : null,
          pickupLng: dropIn ? null : pickup ? String(pickup.lng) : null,
          pickupLocationName: dropIn ? `${store?.name || "Store"} (in-store drop-in)` : pickup?.label || null,
          pickupDate: dropIn ? isoDate(0) : draft.pickupDate,
          pickupTimeSlot: dropIn ? null : draft.pickupSlot,
          hubBranchId: dropIn ? store?.id : hub?.id || undefined,
          collectionMode: draft.mode,
          source: dropIn ? "hub_counter_drop" : undefined,
          referralCode: getStoredReferralCode(),
          intake: {
            collectionMode: draft.mode,
            senderType: draft.senderType,
            companyName: draft.senderType === "business" ? draft.companyName.trim() : null,
            gstNumber: draft.senderType === "business" ? draft.gstNumber.trim().toUpperCase() || null : null,
            customerLat: here?.lat ?? null,
            customerLng: here?.lng ?? null,
            customerAccuracyM: location.accuracyM,
            customerLocationSource: location.source,
            customerLocationLabel: here?.label ?? null,
            storeBranchId: store?.id || hub?.id || null,
          },
        },
        token,
      );
      try {
        sessionStorage.removeItem(draftKey(slug));
      } catch {
        // ignore
      }
      setBookedId(result.id);
      toast({ title: "Booking placed", description: `Booking ${result.requestNumber}` });
    } catch (error) {
      toast({
        title: "Could not place the booking",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (bookedId && token) {
    return (
      <BookingStatusView
        token={token}
        bookingId={bookedId}
        onAllBookings={onOpenBookings}
        onBookAnother={() => {
          const fresh = emptyDraft(user);
          setDraft({
            ...fresh,
            senderType: draft.senderType,
            name: draft.name,
            companyName: draft.companyName,
            gstNumber: draft.gstNumber,
            step: "mode",
          });
          modeTouched.current = false;
          pickupSeeded.current = false;
          setBookedId(null);
        }}
      />
    );
  }

  // ---------- render ----------
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const locationLine = (() => {
    if (location.status === "locating" && !here) return "Finding where you are…";
    if (!here) {
      return location.status === "denied"
        ? "Location is off. Set where you are so we can help faster."
        : "Could not read your location. Set it by hand.";
    }
    const where = here.label === "Your current location" ? "Your current location" : here.label;
    if (nearest && nearest.distance !== null) {
      return nearest.distance <= IN_STORE_RADIUS_M
        ? `You're at ${nearest.store.name}`
        : `${where} · ${formatDistance(nearest.distance)} from ${nearest.store.name}`;
    }
    return where;
  })();

  return (
    <div className="mx-auto w-full max-w-lg px-4 pt-4" data-testid="link-booking-flow">
      {/* Location, read when the link opens; editable any time. */}
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3 py-2.5" data-testid="link-booking-location">
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", atStore ? "bg-primary text-primary-foreground" : "bg-zinc-100 text-zinc-600")}>
          {location.status === "locating" && !here ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm text-zinc-800" title={locationLine}>
          {locationLine}
        </p>
        <button
          type="button"
          className="shrink-0 text-sm font-medium text-primary hover:underline"
          onClick={() => setLocationDialogOpen(true)}
          data-testid="button-edit-location"
        >
          {here ? "Change" : "Set"}
        </button>
      </div>
      <PlacePickerDialog
        open={locationDialogOpen}
        onOpenChange={setLocationDialogOpen}
        title="Where are you now?"
        description="We use this to see if you're at the store and to start your pickup address."
        initial={here}
        onSave={(point) => {
          location.setManual(point);
          if (draft.mode === "doorstep_pickup" && !returnToReview) {
            pickupSeeded.current = true;
            set("pickup", point);
          }
        }}
        onLocateMe={location.refresh}
        isLocating={location.status === "locating"}
        testIdPrefix="current-location"
      />

      {/* Progress */}
      <ol className="mb-4 flex items-center gap-1" aria-label="Booking steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex-1">
            <div className={cn("h-1 rounded-full", i <= stepIndex ? "bg-primary" : "bg-zinc-200")} />
          </li>
        ))}
      </ol>
      <div className="mb-4 flex items-center gap-2">
        {stepIndex > 0 ? (
          <button type="button" onClick={back} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Back" data-testid="button-link-back">
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        <div>
          <p className="text-xs font-medium text-zinc-500">
            Step {stepIndex + 1} of {STEPS.length}
            {hub?.name ? ` · ${hub.name}` : ""}
          </p>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">
            {step === "sender" && "Who is sending?"}
            {step === "mode" && "Drop it in, or we pick it up?"}
            {step === "route" && "From and To"}
            {step === "parcel" && "What are you sending?"}
            {step === "review" && "Check and book"}
          </h1>
        </div>
      </div>

      {step === "sender" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1">
            {([
              { id: "individual" as const, label: "Individual", icon: User },
              { id: "business" as const, label: "Business", icon: Building2 },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => set("senderType", tab.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-semibold",
                  draft.senderType === tab.id ? "bg-white text-primary shadow-sm" : "text-zinc-500",
                )}
                data-testid={`button-sender-type-${tab.id}`}
              >
                <tab.icon className="h-4 w-4" /> {tab.label}
              </button>
            ))}
          </div>

          {draft.senderType === "business" ? (
            <>
              <Field label="Business name">
                <Input value={draft.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="As on your invoice" className="rounded-xl" data-testid="input-link-company" />
              </Field>
              <Field label="GSTIN (optional)" hint="Add it to get a GST invoice.">
                <Input
                  value={draft.gstNumber}
                  onChange={(e) => set("gstNumber", e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 15))}
                  placeholder="15-character GSTIN"
                  className={cn("rounded-xl uppercase", !gstOk && "border-destructive")}
                  data-testid="input-link-gst"
                />
              </Field>
              <Field label="Contact person">
                <Input value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="Who we should ask for" className="rounded-xl" data-testid="input-link-name" />
              </Field>
            </>
          ) : (
            <Field label="Your name">
              <Input value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="Full name" className="rounded-xl" data-testid="input-link-name" />
            </Field>
          )}

          <Field label="Mobile number" hint={phoneMatchesAccount ? undefined : "We send a 6-digit code on WhatsApp."}>
            <div className="flex gap-2">
              <Input
                inputMode="tel"
                value={draft.phone}
                onChange={(e) => {
                  set("phone", e.target.value);
                  setOtpSent(null);
                  setOtp("");
                }}
                placeholder="10-digit mobile"
                className="rounded-xl"
                data-testid="input-link-phone"
              />
              {phoneMatchesAccount ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-50 px-3 text-sm font-medium text-emerald-700" data-testid="text-phone-verified">
                  <ShieldCheck className="h-4 w-4" /> Verified
                </span>
              ) : (
                <Button
                  type="button"
                  variant={otpSent ? "outline" : "default"}
                  className="shrink-0 rounded-xl"
                  disabled={otpBusy || phoneDigits.length !== 10}
                  onClick={() => void sendOtp()}
                  data-testid="button-link-send-otp"
                >
                  {otpBusy && !otpSent ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  {otpSent ? "Resend" : "Send code"}
                </Button>
              )}
            </div>
          </Field>

          {otpSent && !phoneMatchesAccount ? (
            <Field label={`Code sent to ${otpSent.phone}`}>
              <div className="flex gap-2">
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit code"
                  className="rounded-xl tracking-widest"
                  data-testid="input-link-otp"
                />
                <Button
                  type="button"
                  className="shrink-0 rounded-xl"
                  disabled={otpBusy || otp.length !== 6}
                  onClick={() => void verifyOtp()}
                  data-testid="button-link-verify-otp"
                >
                  {otpBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  Verify
                </Button>
              </div>
            </Field>
          ) : null}
          {verified && !phoneMatchesAccount ? (
            <p className="text-xs text-zinc-500">
              You are signed in as {user?.phone}. To book with a different number, verify it with a code.
            </p>
          ) : null}
        </div>
      )}

      {step === "mode" && (
        <div className="space-y-3">
          <ChoiceCard
            selected={draft.mode === "store_drop"}
            onClick={() => {
              modeTouched.current = true;
              set("mode", "store_drop");
            }}
            icon={Store}
            title="In-store drop-in"
            badge={atStore ? "You're here" : undefined}
            body="Bring the parcel to the counter. No pickup address or time needed."
            testId="button-mode-store-drop"
          />
          <ChoiceCard
            selected={draft.mode === "doorstep_pickup"}
            onClick={() => {
              modeTouched.current = true;
              set("mode", "doorstep_pickup");
            }}
            icon={Truck}
            title="Doorstep pickup"
            body="A pickup partner collects from your address at the time you choose."
            testId="button-mode-doorstep"
          />

          {draft.mode === "store_drop" ? (
            hubStore ? (
              <p className="rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                Drop at <span className="font-medium">{hubStore.name}</span>
                {chosenStoreDistance !== null && chosenStoreDistance > IN_STORE_RADIUS_M ? ` · ${formatDistance(chosenStoreDistance)} away` : ""}
              </p>
            ) : storesByDistance.length ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-zinc-800">Which store?</p>
                {storesByDistance.slice(0, 5).map(({ store, distance }) => (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => set("storeId", store.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm",
                      chosenStore?.id === store.id ? "border-primary bg-primary/5" : "border-zinc-200 bg-white",
                    )}
                    data-testid={`button-store-${store.id}`}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-zinc-900">{store.name}</span>
                      {store.address ? <span className="block truncate text-xs text-zinc-500">{store.address}</span> : null}
                    </span>
                    {distance !== null ? <span className="shrink-0 text-xs text-zinc-500">{formatDistance(distance)}</span> : null}
                  </button>
                ))}
              </div>
            ) : storesQuery.isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            ) : (
              <p className="text-sm text-zinc-600">No stores are listed yet. Choose doorstep pickup.</p>
            )
          ) : null}
        </div>
      )}

      {step === "route" && (
        <div className="space-y-4">
          <Section
            title="From"
            icon={draft.mode === "store_drop" ? Store : MapPin}
            action={
              <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => goTo("mode")}>
                {draft.mode === "store_drop" ? "Pickup instead?" : "Drop in instead?"}
              </button>
            }
          >
            {draft.mode === "store_drop" ? (
              <div className="text-sm text-zinc-700">
                <p className="font-medium text-zinc-900">{chosenStore?.name}</p>
                {chosenStore?.address ? <p className="text-zinc-600">{chosenStore.address}</p> : null}
                <p className="mt-1 text-xs text-zinc-500">You hand the parcel in at the counter.</p>
              </div>
            ) : (
              <>
                <PlacePicker
                  value={draft.pickup}
                  onChange={(point) => {
                    pickupSeeded.current = true;
                    set("pickup", point);
                  }}
                  onLocateMe={() => {
                    if (here) set("pickup", here);
                    else location.refresh();
                  }}
                  isLocating={location.status === "locating"}
                  savedAddresses={toSuggestions("sender")}
                  onSelectSaved={(item) => {
                    const point = fromSaved(item);
                    if (point) set("pickup", point);
                  }}
                  placeholder="Search pickup address"
                  testIdPrefix="pickup-place"
                />
                <Input value={draft.pickupLine2} onChange={(e) => set("pickupLine2", e.target.value)} placeholder="Flat / house no., floor, building" className="rounded-xl" data-testid="input-pickup-line2" />
                <div className="space-y-2">
                  <p className="text-sm font-medium text-zinc-800">Pickup time</p>
                  <div className="flex gap-2">
                    {[0, 1, 2].map((offset) => (
                      <button
                        key={offset}
                        type="button"
                        onClick={() => set("pickupDate", isoDate(offset))}
                        className={cn(
                          "flex-1 rounded-xl border px-2 py-2 text-sm",
                          draft.pickupDate === isoDate(offset) ? "border-primary bg-primary/5 font-medium text-primary" : "border-zinc-200",
                        )}
                        data-testid={`button-pickup-day-${offset}`}
                      >
                        {dayLabel(offset)}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {slots.map((slot) => (
                      <button
                        key={slot.value}
                        type="button"
                        onClick={() => set("pickupSlot", slot.value)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs",
                          draft.pickupSlot === slot.value ? "border-primary bg-primary text-primary-foreground" : "border-zinc-200 text-zinc-700",
                        )}
                        data-testid={`button-pickup-slot-${slot.value}`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </Section>

          <Section
            title="To"
            icon={MapPin}
            action={
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => set("international", !draft.international)}
                data-testid="button-toggle-international"
              >
                {draft.international ? "Within India" : "Sending abroad?"}
              </button>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input value={draft.receiverName} onChange={(e) => set("receiverName", e.target.value)} placeholder="Receiver's name" className="rounded-xl" data-testid="input-receiver-name" />
              <Input inputMode="tel" value={draft.receiverPhone} onChange={(e) => set("receiverPhone", e.target.value)} placeholder={draft.international ? "Receiver's phone" : "Receiver's 10-digit mobile"} className="rounded-xl" data-testid="input-receiver-phone" />
            </div>
            <PlacePicker
              value={draft.receiver}
              onChange={(point) => setDraft((d) => ({ ...d, receiver: point, receiverPincode: point.pincode || d.receiverPincode }))}
              savedAddresses={toSuggestions("receiver")}
              onSelectSaved={(item) => {
                const point = fromSaved(item);
                setDraft((d) => ({
                  ...d,
                  receiver: point ?? {
                    lat: 0,
                    lng: 0,
                    label: item.label,
                    address: item.address,
                    city: item.city || "",
                    state: item.state || "",
                    pincode: item.pincode || "",
                  },
                  receiverPincode: item.pincode || d.receiverPincode,
                  receiverName: d.receiverName || item.name || "",
                  receiverPhone: d.receiverPhone || item.phone || "",
                }));
              }}
              markerColor="#16A34A"
              placeholder={draft.international ? "Search address abroad" : "Search delivery address or pincode"}
              testIdPrefix="receiver-place"
            />
            <div className="grid grid-cols-[1fr_8rem] gap-3">
              <Input value={draft.receiverLine2} onChange={(e) => set("receiverLine2", e.target.value)} placeholder="Flat / house no., landmark" className="rounded-xl" data-testid="input-receiver-line2" />
              <Input
                inputMode={draft.international ? "text" : "numeric"}
                value={draft.receiverPincode}
                onChange={(e) => set("receiverPincode", draft.international ? e.target.value.slice(0, 12) : e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={draft.international ? "Postcode" : "Pincode"}
                className="rounded-xl"
                data-testid="input-receiver-pincode"
              />
            </div>
          </Section>
        </div>
      )}

      {step === "parcel" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Weight (kg)" hint="Best guess is fine — we weigh it.">
              <Input inputMode="decimal" value={draft.weight} onChange={(e) => set("weight", e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 2.5" className="rounded-xl" data-testid="input-parcel-weight" />
            </Field>
            <Field label="Boxes">
              <Input inputMode="numeric" value={draft.pieces} onChange={(e) => set("pieces", e.target.value.replace(/\D/g, "").slice(0, 3))} className="rounded-xl" data-testid="input-parcel-pieces" />
            </Field>
          </div>
          <Field label="What's inside">
            <Textarea value={draft.contents} onChange={(e) => set("contents", e.target.value)} placeholder="e.g. clothes, documents, books" rows={2} className="rounded-xl" data-testid="input-parcel-contents" />
          </Field>
          <Field label="Value in ₹ (optional)" hint="Needed for insurance and some couriers.">
            <Input inputMode="numeric" value={draft.declaredValue} onChange={(e) => set("declaredValue", e.target.value.replace(/[^\d.]/g, ""))} className="rounded-xl" data-testid="input-parcel-value" />
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-medium text-zinc-800">Speed</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: "surface" as const, label: "Standard", body: "By road, lower price" },
                { id: "air" as const, label: "Express", body: "By air, faster" },
              ]).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => set("serviceType", option.id)}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left",
                    draft.serviceType === option.id ? "border-primary bg-primary/5" : "border-zinc-200",
                  )}
                  data-testid={`button-service-${option.id}`}
                >
                  <span className="block text-sm font-semibold text-zinc-900">{option.label}</span>
                  <span className="block text-xs text-zinc-500">{option.body}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === "review" && (
        <div className="space-y-3">
          <Section title="Sender" icon={draft.senderType === "business" ? Building2 : User} action={<EditLink onClick={() => edit("sender")} />}>
            <p className="text-sm text-zinc-800">
              {draft.senderType === "business" ? `${draft.companyName} · ${draft.name}` : draft.name} · {verifiedPhone}
            </p>
            {draft.senderType === "business" && draft.gstNumber ? <p className="text-xs text-zinc-500">GSTIN {draft.gstNumber}</p> : null}
          </Section>
          <Section title={draft.mode === "store_drop" ? "In-store drop-in" : "Doorstep pickup"} icon={draft.mode === "store_drop" ? Store : Truck} action={<EditLink onClick={() => edit(draft.mode === "store_drop" ? "mode" : "route")} />}>
            {draft.mode === "store_drop" ? (
              <p className="text-sm text-zinc-800">{chosenStore?.name}{chosenStore?.address ? ` · ${chosenStore.address}` : ""}</p>
            ) : (
              <>
                <p className="text-sm text-zinc-800">{[draft.pickupLine2, draft.pickup?.address || draft.pickup?.label].filter(Boolean).join(", ")}</p>
                <p className="text-xs text-zinc-500">
                  {dayLabel(Math.round((new Date(`${draft.pickupDate}T00:00:00`).getTime() - new Date(`${isoDate(0)}T00:00:00`).getTime()) / 86400000))}
                  {", "}
                  {slots.find((s) => s.value === draft.pickupSlot)?.label || draft.pickupSlot}
                </p>
              </>
            )}
          </Section>
          <Section title="To" icon={MapPin} action={<EditLink onClick={() => edit("route")} />}>
            <p className="text-sm text-zinc-800">{draft.receiverName} · {draft.receiverPhone}</p>
            <p className="text-xs text-zinc-600">
              {[draft.receiverLine2, draft.receiver?.address || draft.receiver?.label, draft.receiverPincode].filter(Boolean).join(", ")}
            </p>
          </Section>
          <Section title="Parcel" icon={Package} action={<EditLink onClick={() => edit("parcel")} />}>
            <p className="text-sm text-zinc-800">
              {draft.weight} kg · {draft.pieces || 1} box{draft.pieces === "1" ? "" : "es"} · {draft.serviceType === "air" ? "Express" : "Standard"}
            </p>
            <p className="text-xs text-zinc-600">
              {draft.contents}
              {draft.declaredValue ? ` · ₹${draft.declaredValue}` : ""}
            </p>
          </Section>
          <p className="px-1 text-xs text-zinc-500">
            The price is confirmed after the parcel is weighed{draft.mode === "doorstep_pickup" ? " at pickup" : " at the counter"}.
          </p>
        </div>
      )}

      {/* Sticky action bar */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex gap-2">
          {step === "review" ? (
            <Button className="h-12 flex-1 rounded-xl text-base" disabled={submitting} onClick={() => void placeBooking()} data-testid="button-link-place-booking">
              {submitting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
              Book now
            </Button>
          ) : (
            <Button
              className="h-12 flex-1 rounded-xl text-base"
              onClick={next}
              disabled={step === "sender" && (!phoneMatchesAccount || !nameOk)}
              data-testid="button-link-continue"
            >
              {returnToReview ? "Save and review" : "Continue"}
            </Button>
          )}
        </div>
        {step === "sender" && !phoneMatchesAccount ? (
          <p className="mt-1.5 text-center text-[11px] text-zinc-500">Verify your number to continue.</p>
        ) : null}
      </div>
    </div>
  );
}

function EditLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
      <Pencil className="h-3 w-3" /> Edit
    </button>
  );
}

