import { useState } from "react";
import { GoogleMapCanvas } from "@/components/maps/GoogleMapCanvas";
import {
  GooglePlacesAutocomplete,
  type SavedAddressSuggestion,
} from "@/components/maps/GooglePlacesAutocomplete";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { reverseGeocode, type PlacePoint } from "./use-live-location";

/** Search (Google Places) + Google Map pin. Tapping or dragging moves the pin. */
export function PlacePicker({
  value,
  onChange,
  onLocateMe,
  isLocating,
  savedAddresses,
  onSelectSaved,
  markerColor,
  mapHeight = 220,
  country,
  placeholder,
  testIdPrefix,
}: {
  value: PlacePoint | null;
  onChange: (point: PlacePoint) => void;
  onLocateMe?: () => void;
  isLocating?: boolean;
  savedAddresses?: SavedAddressSuggestion[];
  onSelectSaved?: (item: SavedAddressSuggestion) => void;
  markerColor?: string;
  mapHeight?: number;
  country?: string;
  placeholder?: string;
  testIdPrefix: string;
}) {
  const [resolving, setResolving] = useState(false);

  async function movePin(lat: number, lng: number) {
    setResolving(true);
    try {
      onChange(await reverseGeocode(lat, lng));
    } finally {
      setResolving(false);
    }
  }

  return (
    <div className="space-y-2">
      <GooglePlacesAutocomplete
        value={value?.address || value?.label || ""}
        country={country}
        placeholder={placeholder}
        onSelect={(item) =>
          onChange({
            lat: item.lat,
            lng: item.lng,
            label: item.displayName || item.address,
            address: item.address || item.displayName,
            city: item.city,
            state: item.state,
            pincode: item.pincode,
            country: item.country,
          })
        }
        onLocateMe={onLocateMe}
        isLocating={isLocating}
        savedAddresses={savedAddresses}
        onSelectSaved={onSelectSaved}
        testIdPrefix={testIdPrefix}
      />
      <div className="relative overflow-hidden rounded-xl border border-zinc-200" style={{ height: mapHeight }}>
        <GoogleMapCanvas
          center={value ? { lat: value.lat, lng: value.lng } : undefined}
          marker={value ? { lat: value.lat, lng: value.lng } : null}
          markerColor={markerColor}
          markerDraggable
          onMarkerDragEnd={({ lat, lng }) => void movePin(lat, lng)}
          onMapClick={({ lat, lng }) => void movePin(lat, lng)}
          zoom={value ? 16 : 5}
          minHeight={mapHeight}
          testId={`${testIdPrefix}-map`}
        />
      </div>
      <p className="text-[11px] text-zinc-500">
        {resolving ? "Finding the address…" : "Search above, or tap / drag the pin on the map."}
      </p>
    </div>
  );
}

/** Dialog used to correct "where are you now" or any single place. */
export function PlacePickerDialog({
  open,
  onOpenChange,
  title,
  description,
  initial,
  onSave,
  onLocateMe,
  isLocating,
  testIdPrefix,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initial: PlacePoint | null;
  onSave: (point: PlacePoint) => void;
  onLocateMe?: () => void;
  isLocating?: boolean;
  testIdPrefix: string;
}) {
  const [draft, setDraft] = useState<PlacePoint | null>(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setDraft(initial);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <PlacePicker
          value={draft}
          onChange={setDraft}
          onLocateMe={onLocateMe}
          isLocating={isLocating}
          mapHeight={260}
          testIdPrefix={testIdPrefix}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!draft}
            onClick={() => {
              if (!draft) return;
              onSave(draft);
              onOpenChange(false);
            }}
            data-testid={`${testIdPrefix}-save`}
          >
            Use this location
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
