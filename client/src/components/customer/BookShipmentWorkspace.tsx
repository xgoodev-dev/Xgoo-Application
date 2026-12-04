import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Globe2, Loader2, LocateFixed, MapPin, Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  BookShipmentMap,
  searchAddresses,
  reverseGeocodePoint,
  type ActivePin,
  type AddressScope,
  type ShipmentMapPoint,
} from "@/components/customer/BookShipmentMap";

export type { ActivePin, AddressScope, ShipmentMapPoint };

export type BookFlowStep = "pickup" | "destination" | "details" | "package" | "review";

export type SavedMapAddress = {
  id: string;
  label: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  name?: string;
  phone?: string;
  isDefault?: boolean;
};

export const DEFAULT_BOOK_FLOW_STEPS: { id: BookFlowStep; label: string }[] = [
  { id: "pickup", label: "From" },
  { id: "destination", label: "To" },
  { id: "details", label: "Details" },
  { id: "package", label: "Package" },
  { id: "review", label: "Confirm" },
];

/** In-store counter drop-in: skip doorstep pickup map. */
export const STORE_DROP_BOOK_FLOW_STEPS: { id: BookFlowStep; label: string }[] = [
  { id: "destination", label: "To" },
  { id: "details", label: "Details" },
  { id: "package", label: "Package" },
  { id: "review", label: "Confirm" },
];

type BookShipmentWorkspaceProps = {
  step: BookFlowStep;
  onStepChange: (step: BookFlowStep) => void;
  scope: AddressScope;
  onScopeChange: (scope: AddressScope) => void;
  pickup: ShipmentMapPoint | null;
  destination: ShipmentMapPoint | null;
  onPickupChange: (point: ShipmentMapPoint) => void;
  onDestinationChange: (point: ShipmentMapPoint) => void;
  children: React.ReactNode;
  onContinue?: () => void | Promise<void>;
  onBack?: () => void;
  continueLabel?: string;
  continueDisabled?: boolean;
  showSubmit?: boolean;
  submitLabel?: string;
  onConfirm?: () => void | Promise<void>;
  confirmDisabled?: boolean;
  isSubmitting?: boolean;
  title?: string;
  subtitle?: string;
  /** When false, the form grows with the page instead of locking to the viewport. */
  fillViewport?: boolean;
  savedPickup?: SavedMapAddress[];
  savedDestination?: SavedMapAddress[];
  onSelectSaved?: (item: SavedMapAddress, pin: ActivePin) => void;
  /** Override step rail (e.g. store drop-in omits pickup). */
  flowSteps?: { id: BookFlowStep; label: string }[];
};

function useIsDesktopLayout() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setIsDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return isDesktop;
}

function shortLabel(point: ShipmentMapPoint | null, fallback: string) {
  if (!point) return fallback;
  return point.city || point.label.split(",")[0] || fallback;
}

export function BookShipmentWorkspace({
  step,
  onStepChange,
  scope,
  onScopeChange,
  pickup,
  destination,
  onPickupChange,
  onDestinationChange,
  children,
  onContinue,
  onBack,
  continueLabel = "Continue",
  continueDisabled,
  showSubmit,
  submitLabel = "Confirm booking",
  onConfirm,
  confirmDisabled,
  isSubmitting,
  title = "Book a shipment",
  subtitle,
  fillViewport = true,
  savedPickup = [],
  savedDestination = [],
  onSelectSaved,
  flowSteps = DEFAULT_BOOK_FLOW_STEPS,
}: BookShipmentWorkspaceProps) {
  const activePin: ActivePin = step === "destination" ? "destination" : "pickup";
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ShipmentMapPoint[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mapStep = step === "pickup" || step === "destination";
  const stepIndex = Math.max(0, flowSteps.findIndex((s) => s.id === step));

  useEffect(() => {
    setQuery("");
    setSuggestions([]);
    setShowSuggestions(false);
  }, [step, scope]);

  useEffect(() => {
    if (!mapStep) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = query.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setIsSearching(false);
      setShowSuggestions(true);
      return;
    }
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const results = await searchAddresses(q, scope);
        setSuggestions(results);
        setShowSuggestions(true);
      } catch {
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, scope, mapStep]);

  const applyPoint = (point: ShipmentMapPoint) => {
    if (activePin === "pickup") onPickupChange(point);
    else onDestinationChange(point);
    setQuery(point.label);
    setShowSuggestions(false);
    setSuggestions([]);
  };

  const savedForStep = (activePin === "pickup" ? savedPickup : savedDestination).filter((item) => {
    if (!query.trim()) return true;
    const hay = [item.label, item.address, item.city, item.state, item.pincode]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  }).slice(0, 5);

  const applySaved = (item: SavedMapAddress) => {
    onSelectSaved?.(item, activePin);
    if (item.lat != null && item.lng != null && Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
      applyPoint({
        lat: item.lat,
        lng: item.lng,
        label: item.address,
        address: item.address,
        city: item.city,
        state: item.state,
        pincode: item.pincode,
      });
      return;
    }
    setQuery(item.address);
    setShowSuggestions(false);
  };

  async function detectCurrentLocation() {
    if (!navigator.geolocation) return;
    setIsDetecting(true);
    onStepChange("pickup");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const point = await reverseGeocodePoint(pos.coords.latitude, pos.coords.longitude);
          onPickupChange(point);
          setQuery(point.label);
        } finally {
          setIsDetecting(false);
        }
      },
      () => setIsDetecting(false),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const activePoint = activePin === "pickup" ? pickup : destination;
  const isDesktop = useIsDesktopLayout();
  const showDesktopMap = Boolean(isDesktop && mapStep);

  const mapPane = (
    <div className="relative h-full min-h-0 w-full overflow-hidden">
      <BookShipmentMap
        scope={scope}
        activePin={mapStep ? activePin : pickup && destination ? "destination" : "pickup"}
        pickup={pickup}
        destination={destination}
        onPickupChange={onPickupChange}
        onDestinationChange={onDestinationChange}
        className="absolute inset-0 h-full w-full rounded-none border-0"
      />
      <div className="pointer-events-none absolute left-2 top-2 z-[500] flex gap-1.5">
        <span className="rounded-md bg-white/95 px-2 py-1 text-[10px] font-medium text-zinc-700 shadow-sm ring-1 ring-zinc-200">
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[#FF4907]" /> From
        </span>
        <span className="rounded-md bg-white/95 px-2 py-1 text-[10px] font-medium text-zinc-700 shadow-sm ring-1 ring-zinc-200">
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-green-600" /> To
        </span>
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        "flex w-full flex-col bg-[#F9FAFB] lg:flex-row",
        fillViewport && "h-full max-h-full min-h-0 overflow-hidden",
      )}
      data-testid="book-shipment-workspace"
    >
      <aside
        className={cn(
          "flex w-full flex-col border-zinc-200 bg-white lg:h-full lg:w-[400px] lg:flex-none lg:border-r lg:overflow-hidden",
          fillViewport ? "min-h-0 flex-1 overflow-hidden" : "min-h-[100dvh]",
        )}
      >
        <div className={cn(fillViewport ? "min-h-0 flex-1 overflow-y-auto" : "flex-1")}>
          <div className="space-y-2.5 px-4 pb-2 pt-3">
            <div>
              <h1 className="text-base font-bold tracking-tight text-zinc-900" data-testid="text-booking-title">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-0.5 line-clamp-1 text-xs font-medium text-[#FF4907]" data-testid="text-booking-hub">
                  {subtitle}
                </p>
              ) : null}
              <p className="mt-0.5 text-xs text-zinc-500">
                Step {stepIndex + 1} of {flowSteps.length} — {flowSteps[stepIndex]?.label}
              </p>
            </div>

            <ol
              className={cn("grid gap-1", flowSteps.length <= 4 ? "grid-cols-4" : "grid-cols-5")}
              aria-label="Booking steps"
            >
              {flowSteps.map((s, i) => {
                const done = i < stepIndex;
                const active = s.id === step;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (i <= stepIndex) onStepChange(s.id);
                      }}
                      className={cn(
                        "w-full rounded-md px-0.5 py-1 text-center text-[10px] font-semibold uppercase tracking-wide transition-colors",
                        active && "bg-[#FF4907] text-white",
                        done && !active && "bg-[#FF4907]/15 text-[#FF4907]",
                        !done && !active && "bg-zinc-100 text-zinc-400",
                      )}
                      data-testid={`book-step-${s.id}`}
                    >
                      {s.label}
                    </button>
                  </li>
                );
              })}
            </ol>

            {mapStep && (
              <>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1" role="tablist">
                  <button
                    type="button"
                    onClick={() => onScopeChange("domestic")}
                    data-testid="scope-domestic"
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold",
                      scope === "domestic" ? "bg-white text-[#FF4907] shadow-sm" : "text-zinc-500",
                    )}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Domestic
                  </button>
                  <button
                    type="button"
                    onClick={() => onScopeChange("international")}
                    data-testid="scope-international"
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold",
                      scope === "international" ? "bg-white text-[#FF4907] shadow-sm" : "text-zinc-500",
                    )}
                  >
                    <Globe2 className="h-3.5 w-3.5" />
                    International
                  </button>
                </div>

                <div className="relative">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                      <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onFocus={() => setShowSuggestions(true)}
                        placeholder={
                          step === "pickup"
                            ? "Search From / pickup address…"
                            : scope === "international"
                              ? "Search To address worldwide…"
                              : "Search To / destination address…"
                        }
                        className="h-10 rounded-xl border-zinc-200 bg-zinc-50 pl-9"
                        data-testid="input-map-address-search"
                        autoComplete="off"
                      />
                      {isSearching && (
                        <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-zinc-400" />
                      )}
                    </div>
                    {step === "pickup" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 shrink-0 rounded-xl"
                        onClick={detectCurrentLocation}
                        disabled={isDetecting}
                        data-testid="button-detect-pickup"
                      >
                        {isDetecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                      </Button>
                    )}
                  </div>
                  {showSuggestions && (savedForStep.length > 0 || suggestions.length > 0) && (
                    <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-auto border border-zinc-200 bg-white py-1 shadow-lg">
                      {savedForStep.length > 0 ? (
                        <li className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                          Saved
                        </li>
                      ) : null}
                      {savedForStep.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-zinc-50"
                            onClick={() => applySaved(item)}
                          >
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF4907]" />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-800">
                                <span className="truncate">{item.label || "Saved address"}</span>
                                {item.isDefault ? (
                                  <Star className="h-3 w-3 fill-[#FF4907] text-[#FF4907]" />
                                ) : null}
                              </span>
                              <span className="mt-0.5 line-clamp-2 text-xs text-zinc-500">
                                {[item.address, item.city].filter(Boolean).join(", ")}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                      {suggestions.length > 0 ? (
                        <li className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                          Places
                        </li>
                      ) : null}
                      {suggestions.map((s, i) => (
                        <li key={`${s.lat}-${s.lng}-${i}`}>
                          <button
                            type="button"
                            className="w-full px-3 py-2.5 text-left text-sm text-zinc-700 hover:bg-zinc-50"
                            onClick={() => applyPoint(s)}
                          >
                            <span className="line-clamp-2">{s.label}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            {!mapStep && (
              <div className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4907]" />
                <span className="min-w-0 truncate font-medium text-zinc-800">{shortLabel(pickup, "From")}</span>
                <span className="text-zinc-300">→</span>
                <span className="min-w-0 truncate font-medium text-zinc-800">
                  {shortLabel(destination, "To")}
                </span>
              </div>
            )}
          </div>

          <div className="px-4 pb-4">
            {mapStep ? (
              activePoint ? (
                <div
                  className={cn(
                    "mb-3 rounded-xl px-3 py-2 text-xs",
                    step === "pickup" ? "bg-[#FF4907]/5 text-zinc-700" : "bg-green-50 text-zinc-700",
                  )}
                >
                  <p className="font-semibold text-zinc-900">
                    {step === "pickup" ? "From address set" : "To address set"}
                  </p>
                  <p className="mt-0.5 line-clamp-2">{activePoint.label}</p>
                  <p className="mt-1 text-[11px] text-zinc-400">Confirm the address details below.</p>
                </div>
              ) : (
                <p className="mb-3 text-xs text-zinc-500">
                  {step === "pickup"
                    ? "Search an address or use current location for the From / pickup address."
                    : "Search an address for where this parcel is going (To)."}
                </p>
              )
            ) : null}
            {mapStep && !isDesktop ? (
              <div className="relative mb-3 h-40 overflow-hidden rounded-xl border border-zinc-200">
                {mapPane}
              </div>
            ) : null}
            {children}
          </div>
        </div>

        <div className="sticky bottom-0 shrink-0 border-t border-zinc-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <Button
                type="button"
                variant="outline"
                className="h-11 shrink-0 rounded-xl"
                onClick={onBack}
                data-testid="button-booking-back"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )}
            {showSubmit ? (
              <Button
                type="button"
                className="h-11 flex-1 rounded-xl bg-[#FF4907] font-semibold text-white hover:bg-[#e03d00]"
                disabled={isSubmitting || continueDisabled || confirmDisabled}
                onClick={() => void onConfirm?.()}
                data-testid="button-submit-booking"
              >
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {submitLabel}
              </Button>
            ) : (
              <Button
                type="button"
                className="h-11 flex-1 rounded-xl bg-[#FF4907] font-semibold text-white hover:bg-[#e03d00]"
                onClick={() => void onContinue?.()}
                disabled={continueDisabled}
                data-testid="button-booking-continue"
              >
                {continueLabel}
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </aside>

      {showDesktopMap ? (
        <div className="relative hidden min-h-0 flex-1 overflow-hidden lg:block">{mapPane}</div>
      ) : null}
    </div>
  );
}
