import { useCallback, useEffect, useRef, useState } from "react";

export type PlacePoint = {
  lat: number;
  lng: number;
  label: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
};

export type LiveLocationStatus = "locating" | "ready" | "denied" | "unavailable";

export type LiveLocation = {
  status: LiveLocationStatus;
  point: PlacePoint | null;
  accuracyM: number | null;
  source: "gps" | "manual" | null;
  /** Ask the browser again (e.g. after the customer allowed location). */
  refresh: () => void;
  /** Customer picked a place on the map / search instead of GPS. */
  setManual: (point: PlacePoint) => void;
};

export async function reverseGeocode(lat: number, lng: number): Promise<PlacePoint> {
  const fallback: PlacePoint = {
    lat,
    lng,
    label: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    address: "",
    city: "",
    state: "",
    pincode: "",
  };
  try {
    const res = await fetch(`/api/maps/reverse-geocode?lat=${lat}&lng=${lng}`);
    if (!res.ok) return fallback;
    const data = (await res.json()) as Partial<{
      displayName: string;
      address: string;
      city: string;
      state: string;
      pincode: string;
      country: string;
    }>;
    return {
      lat,
      lng,
      label: data.displayName || data.address || fallback.label,
      address: data.address || data.displayName || "",
      city: data.city || "",
      state: data.state || "",
      pincode: data.pincode || "",
      country: data.country,
    };
  } catch {
    return fallback;
  }
}

/**
 * Asks for the customer's position as soon as the booking link opens.
 * Never blocks the flow: if it is denied, the customer can still set a place by hand.
 */
export function useLiveLocation(): LiveLocation {
  const [status, setStatus] = useState<LiveLocationStatus>("locating");
  const [point, setPoint] = useState<PlacePoint | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [source, setSource] = useState<"gps" | "manual" | null>(null);
  const manualRef = useRef(false);
  const requestId = useRef(0);

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      return;
    }
    const id = ++requestId.current;
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (id !== requestId.current || manualRef.current) return;
        const { latitude, longitude, accuracy } = pos.coords;
        setAccuracyM(Number.isFinite(accuracy) ? Math.round(accuracy) : null);
        setPoint({
          lat: latitude,
          lng: longitude,
          label: "Your current location",
          address: "",
          city: "",
          state: "",
          pincode: "",
        });
        setSource("gps");
        setStatus("ready");
        const place = await reverseGeocode(latitude, longitude);
        if (id !== requestId.current || manualRef.current) return;
        setPoint(place);
      },
      (error) => {
        if (id !== requestId.current || manualRef.current) return;
        setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const refresh = useCallback(() => {
    manualRef.current = false;
    locate();
  }, [locate]);

  const setManual = useCallback((next: PlacePoint) => {
    manualRef.current = true;
    requestId.current += 1;
    setPoint(next);
    setAccuracyM(null);
    setSource("manual");
    setStatus("ready");
  }, []);

  return { status, point, accuracyM, source, refresh, setManual };
}
