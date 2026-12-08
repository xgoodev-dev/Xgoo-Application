/**
 * Google Maps Platform Geocoding, Places, and Directions Integration.
 *
 * Provides central, cached, and robust location services for:
 * - Address search and geocoding (address -> lat/lng)
 * - Reverse geocoding (lat/lng -> address/pincode/city/state)
 * - Pincode lookup
 * - Places autocomplete
 * - Driving route calculation (directions, polylines, road distance, travel duration)
 * - Local Haversine distance calculation (zero-cost geographic distance in km)
 */

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  placeId?: string;
}

export interface AutocompletePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

export interface RouteResult {
  polyline: string; // Encoded polyline or coordinate list
  points: [number, number][]; // [lat, lng] array
  distanceKm: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
}

/** Haversine distance in kilometers between two lat/lng points */
export function distanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normalizePincode(pincode: string): string {
  return (pincode || "").replace(/\D/g, "").slice(0, 6);
}

const ISO_COUNTRY_ALIASES: Record<string, string> = {
  INDIA: "IN",
  IND: "IN",
  USA: "US",
  "UNITED STATES": "US",
  "UNITED STATES OF AMERICA": "US",
  UK: "GB",
  "UNITED KINGDOM": "GB",
  "GREAT BRITAIN": "GB",
  UAE: "AE",
  "UNITED ARAB EMIRATES": "AE",
  "SAUDI ARABIA": "SA",
  "HONG KONG": "HK",
  "NEW ZEALAND": "NZ",
};

export function isoCountryCode(value: string | null | undefined): string {
  const raw = (value || "").trim().toUpperCase();
  if (!raw) return "";
  const paren = raw.match(/\(([A-Z]{2,3})\)$/);
  if (paren) {
    const inner = paren[1] === "UK" ? "GB" : paren[1];
    if (inner === "IND") return "IN";
    if (inner === "USA") return "US";
    if (/^[A-Z]{2}$/.test(inner)) return inner;
  }
  if (raw === "UK") return "GB";
  if (raw === "IND") return "IN";
  if (/^[A-Z]{2}$/.test(raw)) return raw;
  const stripped = raw.replace(/\s*\([A-Z]{2,3}\)$/, "").trim();
  return ISO_COUNTRY_ALIASES[raw] || ISO_COUNTRY_ALIASES[stripped] || "";
}

export function isUsPostalCode(value: string | null | undefined): boolean {
  const compact = (value || "").trim().replace(/\s+/g, "");
  return /^\d{5}(-\d{4})?$/.test(compact);
}

/** Pick the postal-lookup country. 5-digit ZIPs are US, not India. */
export function resolvePostalCountry(
  hintedCountry: string | null | undefined,
  pincode: string | null | undefined,
): string {
  const hint = isoCountryCode(hintedCountry);
  const compact = (pincode || "").trim().replace(/\s+/g, "");
  if (isUsPostalCode(compact)) {
    if (hint && hint !== "IN") return hint;
    return "US";
  }
  if (/^\d{6}$/.test(compact)) return hint || "IN";
  return hint || "";
}

function looksLikePostalCode(value: string): boolean {
  const compact = value.replace(/\s+/g, "");
  return compact.length >= 3 && compact.length <= 12 && /\d/.test(compact);
}

// Simple in-memory LRU cache with TTL (1 hour default) to prevent redundant Google API calls
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

function getCached<T>(key: string): T | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  // Bound cache size to prevent memory leaks
  if (cache.size > 2000) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/**
 * Key for server-side Google calls (Geocoding, Places, Directions, Static Maps).
 * Google rejects website-referrer-restricted keys for these, so a separate server key
 * (GOOGLE_MAPS_SERVER_API_KEY, restricted by IP or API) wins over the browser key.
 */
export function getGoogleMapsApiKey(): string | null {
  const key =
    process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    "";
  return key || null;
}

/** Key embedded in pages a browser / WebView loads (Maps JavaScript API). */
export function getGoogleMapsBrowserKey(): string | null {
  const key =
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() ||
    "";
  return key || null;
}

// ---------------------------------------------------------------------------
// Google Maps API Parsers
// ---------------------------------------------------------------------------

type GoogleAddressComponent = {
  long_name: string;
  short_name: string;
  types: string[];
};

type GoogleGeocodeItem = {
  place_id?: string;
  formatted_address: string;
  geometry: {
    location: { lat: number; lng: number };
  };
  address_components: GoogleAddressComponent[];
};

function parseGoogleGeocodeItem(item: GoogleGeocodeItem): GeocodeResult {
  const comp = (type: string, useShort = false) => {
    const found = item.address_components?.find((c) => c.types.includes(type));
    return found ? (useShort ? found.short_name : found.long_name) : "";
  };

  const premise = comp("premise") || comp("subpremise");
  const streetNumber = comp("street_number");
  const route = comp("route");
  const sublocality =
    comp("sublocality_level_1") || comp("sublocality") || comp("neighborhood");
  const locality = comp("locality") || comp("postal_town") || comp("administrative_area_level_2");
  const state = comp("administrative_area_level_1");
  const pincode = normalizePincode(comp("postal_code"));
  const country = comp("country");

  const streetParts = [premise, streetNumber, route].filter(Boolean).join(" ");
  const addressLine = [streetParts, sublocality].filter(Boolean).join(", ") || item.formatted_address;

  return {
    lat: item.geometry.location.lat,
    lng: item.geometry.location.lng,
    displayName: item.formatted_address,
    address: addressLine,
    city: locality || sublocality || "",
    state: state || "",
    pincode,
    country,
    placeId: item.place_id,
  };
}

// ---------------------------------------------------------------------------
// Public Geocoding & Address Search API
// ---------------------------------------------------------------------------

export async function lookupIndianPincode(pincode: string): Promise<GeocodeResult | null> {
  const pin = normalizePincode(pincode);
  if (pin.length !== 6) return null;

  const cacheKey = `pinlookup:${pin}`;
  const cached = getCached<GeocodeResult>(cacheKey);
  if (cached) return cached;

  try {
    const { checkDelhiveryPincode, getDelhiveryConfigFromEnv } = await import("./integrations/delhivery");
    const config = getDelhiveryConfigFromEnv();
    if (config) {
      const info = await checkDelhiveryPincode(config, pin);
      if (info.city || info.district) {
        const city = info.city || info.district || "";
        const result: GeocodeResult = {
          lat: 0,
          lng: 0,
          displayName: [city, info.state, pin].filter(Boolean).join(", "),
          address: [info.hub, city].filter(Boolean).join(", "),
          city,
          state: info.state || "",
          pincode: pin,
          country: "India",
        };
        setCached(cacheKey, result);
        return result;
      }
    }
  } catch (err) {
    console.warn("Delhivery pincode lookup failed:", err);
  }

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?components=postal_code:${pin}|country:IN&key=${apiKey}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          results?: GoogleGeocodeItem[];
        };
        if (data.status === "OK" && data.results?.length) {
          const mapped = parseGoogleGeocodeItem(data.results[0]);
          if (!mapped.pincode) mapped.pincode = pin;
          setCached(cacheKey, mapped);
          return mapped;
        }
      }
    } catch (err) {
      console.warn("Google pincode lookup failed:", err);
    }
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: AbortSignal.timeout(8_000),
    });
    const data = (await res.json()) as Array<{
      Status?: string;
      PostOffice?: Array<{
        Name?: string;
        District?: string;
        Block?: string;
        State?: string;
        Pincode?: string;
      }>;
    }>;
    const offices = data?.[0]?.Status === "Success" ? data[0].PostOffice || [] : [];
    const office = offices[0];
    if (office) {
      const city = office.Name || office.Block || office.District || "";
      const result: GeocodeResult = {
        lat: 0,
        lng: 0,
        displayName: [office.Name, office.District, office.State, pin].filter(Boolean).join(", "),
        address: office.Name || "",
        city,
        state: office.State || "",
        pincode: pin,
        country: "India",
      };
      setCached(cacheKey, result);
      return result;
    }
  } catch (err) {
    console.warn("India Post pincode lookup failed:", err);
  }

  return null;
}

function googlePostalCode(item: GoogleGeocodeItem): string {
  return item.address_components?.find((component) => component.types.includes("postal_code"))?.long_name?.trim() || "";
}

function withInternationalPostal(mapped: GeocodeResult, item: GoogleGeocodeItem, fallbackPostal: string, country: string): GeocodeResult {
  const postal = googlePostalCode(item) || fallbackPostal;
  return {
    ...mapped,
    pincode: postal,
    country: isoCountryCode(mapped.country) || country,
    displayName:
      [mapped.city, mapped.state, postal].filter(Boolean).join(", ") || mapped.displayName,
  };
}

async function lookupPostalViaGoogle(country: string, postal: string): Promise<GeocodeResult | null> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return null;
  const queries = [
    `https://maps.googleapis.com/maps/api/geocode/json?components=${encodeURIComponent(
      `postal_code:${postal}|country:${country}`,
    )}&key=${apiKey}`,
    `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      `${postal}, ${country}`,
    )}&components=country:${country}&key=${apiKey}`,
  ];
  for (const url of queries) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { status: string; results?: GoogleGeocodeItem[] };
      if (data.status !== "OK" || !data.results?.length) continue;
      return withInternationalPostal(parseGoogleGeocodeItem(data.results[0]), data.results[0], postal, country);
    } catch (err) {
      console.warn("Google international postal lookup failed:", err);
    }
  }
  return null;
}

async function lookupPostalViaZippopotam(country: string, postal: string): Promise<GeocodeResult | null> {
  const compact = postal.replace(/\s+/g, "");
  const candidates = country === "GB"
    ? [compact, compact.slice(0, -3), compact.split(/[\s]/)[0]].filter((value, index, all) => value && all.indexOf(value) === index)
    : [compact];
  for (const candidate of candidates) {
    try {
      const res = await fetch(`https://api.zippopotam.us/${country.toLowerCase()}/${encodeURIComponent(candidate)}`, {
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        "post code"?: string;
        country?: string;
        places?: Array<{
          "place name"?: string;
          state?: string;
          "state abbreviation"?: string;
          latitude?: string;
          longitude?: string;
        }>;
      };
      const place = data.places?.[0];
      if (!place?.["place name"]) continue;
      const city = place["place name"];
      const state = place.state || place["state abbreviation"] || "";
      const pin = data["post code"] || postal;
      return {
        lat: Number.parseFloat(place.latitude || "") || 0,
        lng: Number.parseFloat(place.longitude || "") || 0,
        displayName: [city, state, pin].filter(Boolean).join(", "),
        address: [city, state].filter(Boolean).join(", "),
        city,
        state,
        pincode: pin,
        country,
      };
    } catch (err) {
      console.warn("Zippopotam postal lookup failed:", err);
    }
  }
  return null;
}

export async function lookupInternationalPostal(
  country: string | null | undefined,
  postal: string | null | undefined,
): Promise<GeocodeResult | null> {
  const cc = isoCountryCode(country);
  const pin = (postal || "").trim().replace(/\s+/g, " ");
  if (!cc || cc === "IN" || !looksLikePostalCode(pin)) return null;

  const cacheKey = `intlpin:${cc}:${pin.toUpperCase()}`;
  const cached = getCached<GeocodeResult>(cacheKey);
  if (cached) return cached;

  const result =
    (await lookupPostalViaZippopotam(cc, pin)) ||
    (await lookupPostalViaGoogle(cc, pin));
  if (result) {
    setCached(cacheKey, result);
    return result;
  }
  return null;
}

export async function searchInternationalAddresses(
  country: string | null | undefined,
  query: string,
  limit = 5,
): Promise<GeocodeResult[]> {
  const cc = isoCountryCode(country);
  const q = query.trim();
  if (!cc || cc === "IN" || q.length < 2) return [];

  if (looksLikePostalCode(q)) {
    const one = await lookupInternationalPostal(cc, q);
    return one ? [one] : [];
  }

  const cacheKey = `intlsearch:${cc}:${q.toLowerCase()}:${limit}`;
  const cached = getCached<GeocodeResult[]>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        q,
      )}&components=country:${cc}&key=${apiKey}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (res.ok) {
        const data = (await res.json()) as { status: string; results?: GoogleGeocodeItem[] };
        if (data.status === "OK" && data.results?.length) {
          const mapped = data.results.slice(0, limit).map((item) =>
            withInternationalPostal(parseGoogleGeocodeItem(item), item, googlePostalCode(item), cc),
          );
          setCached(cacheKey, mapped);
          return mapped;
        }
      }
    } catch (err) {
      console.warn("Google international address search failed:", err);
    }
  }

  return [];
}

export async function searchIndianAddresses(
  query: string,
  limit = 5,
): Promise<GeocodeResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const pin = normalizePincode(q);
  if (pin.length === 6 && /^\d{6}$/.test(q.replace(/\s/g, ""))) {
    const one = await lookupIndianPincode(pin);
    return one ? [one] : [];
  }

  const cacheKey = `search:${q.toLowerCase()}:${limit}`;
  const cached = getCached<GeocodeResult[]>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        q,
      )}&components=country:IN&key=${apiKey}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          results?: GoogleGeocodeItem[];
        };
        if (data.status === "OK" && data.results?.length) {
          const mapped = data.results.slice(0, limit).map(parseGoogleGeocodeItem);
          setCached(cacheKey, mapped);
          return mapped;
        }
      }
    } catch (err) {
      console.warn("Google Maps Geocoding search failed:", err);
    }
  }

  return [];
}

export async function reverseGeocodeLatLng(
  lat: number,
  lng: number,
): Promise<GeocodeResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const roundedLat = Number(lat.toFixed(6));
  const roundedLng = Number(lng.toFixed(6));
  const cacheKey = `rev:${roundedLat},${roundedLng}`;
  const cached = getCached<GeocodeResult>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${roundedLat},${roundedLng}&key=${apiKey}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          results?: GoogleGeocodeItem[];
        };
        if (data.status === "OK" && data.results?.length) {
          const result = parseGoogleGeocodeItem(data.results[0]);
          setCached(cacheKey, result);
          return result;
        }
      }
    } catch (err) {
      console.warn("Google Maps reverse geocoding failed:", err);
    }
  }

  return null;
}

export async function geocodeIndianPincode(
  pincode: string,
): Promise<{ lat: number; lng: number } | null> {
  const normalized = normalizePincode(pincode);
  if (normalized.length !== 6) return null;

  const cacheKey = `pincode:${normalized}`;
  const cached = getCached<{ lat: number; lng: number }>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?components=postal_code:${normalized}|country:IN&key=${apiKey}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          results?: GoogleGeocodeItem[];
        };
        if (data.status === "OK" && data.results?.length) {
          const loc = data.results[0].geometry.location;
          const coords = { lat: loc.lat, lng: loc.lng };
          setCached(cacheKey, coords);
          return coords;
        }
      }
    } catch (err) {
      console.warn("Google Maps pincode geocode failed:", err);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Google Places Autocomplete API
// ---------------------------------------------------------------------------

export async function getPlacesAutocomplete(
  input: string,
  country = "IN",
): Promise<AutocompletePrediction[]> {
  const q = input.trim();
  if (q.length < 2) return [];

  const cacheKey = `ac:${country}:${q.toLowerCase()}`;
  const cached = getCached<AutocompletePrediction[]>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    // Return empty or mapped from standard search
    const results = await searchIndianAddresses(q, 6);
    return results.map((item, idx) => ({
      placeId: item.placeId || `fallback-${idx}`,
      description: item.displayName,
      mainText: item.address,
      secondaryText: [item.city, item.state, item.pincode].filter(Boolean).join(", "),
    }));
  }

  try {
    const countryParam = country ? `&components=country:${country.toLowerCase()}` : "";
    const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
      q,
    )}${countryParam}&key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      status: string;
      predictions?: Array<{
        place_id: string;
        description: string;
        structured_formatting?: {
          main_text?: string;
          secondary_text?: string;
        };
      }>;
    };

    if (data.status === "OK" && data.predictions) {
      const mapped = data.predictions.map((p) => ({
        placeId: p.place_id,
        description: p.description,
        mainText: p.structured_formatting?.main_text || p.description,
        secondaryText: p.structured_formatting?.secondary_text || "",
      }));
      setCached(cacheKey, mapped, 10 * 60 * 1000); // 10 min cache
      return mapped;
    }
    return [];
  } catch (err) {
    console.warn("Places autocomplete failed:", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Google Directions API & Route Polyline Decoding
// ---------------------------------------------------------------------------

function decodeGooglePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export async function getDirectionsRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): Promise<RouteResult | null> {
  const oLat = Number(originLat.toFixed(5));
  const oLng = Number(originLng.toFixed(5));
  const dLat = Number(destLat.toFixed(5));
  const dLng = Number(destLng.toFixed(5));
  const cacheKey = `route:${oLat},${oLng}->${dLat},${dLng}`;

  const cached = getCached<RouteResult>(cacheKey);
  if (cached) return cached;

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${oLat},${oLng}&destination=${dLat},${dLng}&mode=driving&key=${apiKey}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          status: string;
          routes?: Array<{
            overview_polyline?: { points?: string };
            legs?: Array<{
              distance?: { value: number; text: string };
              duration?: { value: number; text: string };
            }>;
          }>;
        };

        if (data.status === "OK" && data.routes?.length) {
          const route = data.routes[0];
          const polyline = route.overview_polyline?.points || "";
          const points = polyline ? decodeGooglePolyline(polyline) : [];
          const leg = route.legs?.[0];
          const distMeters = leg?.distance?.value ?? 0;
          const durationSeconds = leg?.duration?.value ?? 0;

          const result: RouteResult = {
            polyline,
            points,
            distanceKm: Math.round((distMeters / 1000) * 10) / 10,
            distanceText: leg?.distance?.text || `${(distMeters / 1000).toFixed(1)} km`,
            durationSeconds,
            durationText: leg?.duration?.text || `${Math.round(durationSeconds / 60)} mins`,
          };
          setCached(cacheKey, result);
          return result;
        }
      }
    } catch (err) {
      console.warn("Google Directions API failed, using fallback:", err);
    }
  }

  // Fallback: Haversine distance with straight line points
  const dist = distanceKm(oLat, oLng, dLat, dLng);
  const approxSpeedKmh = 45; // average road transit speed in India
  const approxDurationSec = Math.round((dist / approxSpeedKmh) * 3600);
  const fallbackResult: RouteResult = {
    polyline: "",
    points: [
      [oLat, oLng],
      [dLat, dLng],
    ],
    distanceKm: Math.round(dist * 10) / 10,
    distanceText: `${Math.round(dist * 10) / 10} km`,
    durationSeconds: approxDurationSec,
    durationText: `${Math.max(1, Math.round(approxDurationSec / 60))} mins`,
  };
  setCached(cacheKey, fallbackResult);
  return fallbackResult;
}

export type StaticMapMarker = {
  lat: number;
  lng: number;
  color?: string;
  label?: string;
};

function circlePathPoints(lat: number, lng: number, radiusKm: number, steps = 32): string {
  const latDeg = radiusKm / 111.32;
  const lngDeg = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    parts.push(`${(lat + latDeg * Math.sin(t)).toFixed(5)},${(lng + lngDeg * Math.cos(t)).toFixed(5)}`);
  }
  return parts.join("|");
}

export async function fetchGoogleStaticMap(input: {
  lat: number;
  lng: number;
  zoom: number;
  width: number;
  height: number;
  markers?: StaticMapMarker[];
  circleKm?: number | null;
}): Promise<{ buffer: Buffer; contentType: string } | null> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return null;

  const search = new URLSearchParams({
    center: `${input.lat},${input.lng}`,
    zoom: String(input.zoom),
    size: `${input.width}x${input.height}`,
    scale: "2",
    maptype: "roadmap",
    key: apiKey,
  });

  for (const marker of input.markers ?? []) {
    const color = (marker.color || "0xFF4907").replace("#", "0x");
    const label = marker.label ? `label:${marker.label.slice(0, 1)}|` : "";
    search.append("markers", `color:${color}|${label}${marker.lat},${marker.lng}`);
  }

  if (input.circleKm && input.circleKm > 0) {
    search.append(
      "path",
      `fillcolor:0xFF490722|color:0xFF4907|weight:2|${circlePathPoints(input.lat, input.lng, input.circleKm)}`,
    );
  }

  const response = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${search.toString()}`);
  if (!response.ok) {
    console.warn("Google Static Maps HTTP", response.status);
    return null;
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.startsWith("image/")) return null;
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength < 400) return null;
  return { buffer, contentType };
}
