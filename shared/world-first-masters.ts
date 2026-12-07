import catalog from "./world-first-masters.json";

export type WorldFirstMasterRow = {
  name: string;
  code: string;
  vendorCode?: string;
};

export const WORLD_FIRST_PRODUCTS: WorldFirstMasterRow[] = catalog.product;
export const WORLD_FIRST_VENDORS: WorldFirstMasterRow[] = catalog.vendor;
export const WORLD_FIRST_SERVICES: WorldFirstMasterRow[] = catalog.service;
export const WORLD_FIRST_ORIGINS: WorldFirstMasterRow[] = catalog.origin;
export const WORLD_FIRST_DESTINATIONS: WorldFirstMasterRow[] = catalog.destination;

function uniq(rows: WorldFirstMasterRow[]): WorldFirstMasterRow[] {
  const seen = new Set<string>();
  const out: WorldFirstMasterRow[] = [];
  for (const row of rows) {
    const key = `${row.name}|${row.code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

/** Origin hubs plus destination stations, so both HYDERABAD/HYD and A S PETA/A01 are searchable. */
export const WORLD_FIRST_STATIONS: WorldFirstMasterRow[] = uniq([
  ...WORLD_FIRST_ORIGINS,
  ...WORLD_FIRST_DESTINATIONS,
]);

export function isWorldFirstCountryCode(code?: string | null): boolean {
  return /^[A-Z]{2}$/.test((code || "").trim());
}

export function findWorldFirstMaster(
  rows: WorldFirstMasterRow[],
  value?: string | null,
): WorldFirstMasterRow | undefined {
  const raw = (value || "").trim();
  if (!raw) return undefined;
  const v = raw.toLowerCase();
  const stripped = v.replace(/\s*\([a-z]{2,3}\)\s*$/i, "").trim();
  return (
    rows.find((row) => row.name.toLowerCase() === v || row.code.toLowerCase() === v) ||
    (stripped !== v
      ? rows.find((row) => row.name.toLowerCase() === stripped || row.code.toLowerCase() === stripped)
      : undefined)
  );
}

/** ISO-2 country for a World First destination name/code. Maps WF's IND → IN. */
export function worldFirstCountryIso(value?: string | null): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const upper = raw.toUpperCase();
  const paren = upper.match(/\(([A-Z]{2,3})\)$/);
  const token = paren ? paren[1] : upper;
  if (token === "UK") return "GB";
  if (token === "IND" || token === "INDIA") return "IN";
  if (token === "USA") return "US";
  if (/^[A-Z]{2}$/.test(token)) return token;
  const stripped = raw.replace(/\s*\([A-Z]{2,3}\)$/i, "").trim();
  if (/^united states/i.test(stripped)) return "US";
  const row = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, stripped || raw);
  if (!row) return "";
  const code = row.code.trim().toUpperCase();
  if (code === "IND") return "IN";
  if (/^[A-Z]{2}$/.test(code)) return code;
  return "";
}

export const WORLD_FIRST_COUNTRY_DESTINATIONS: WorldFirstMasterRow[] = uniq(
  WORLD_FIRST_DESTINATIONS.filter((row) => {
    const code = row.code.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(code) || code === "IND";
  }),
);

/**
 * World First (Xpresion) only sells international products on our account: the product master is
 * INTL DOCUMENT (DOX) / INTL SAMPLE (SPX) and every vendor is an international carrier.
 * There is no domestic product, so Hub books World First as international only.
 */
export const WORLD_FIRST_INTERNATIONAL_ONLY = true;

/** 2-letter rows in the WF destination master that are Indian regions or cities, not countries. */
const NON_COUNTRY_DESTINATION_CODES = new Set(["JK", "ED"]);

/**
 * Countries the portal master is missing but World First routes ship to (AU/NZ/SG/SA/… services).
 * The booking API takes the ISO-2 code as DestinationName, and the connector checks it live first.
 */
const EXTRA_INTERNATIONAL_DESTINATIONS: WorldFirstMasterRow[] = [
  { name: "Argentina", code: "AR" },
  { name: "Armenia", code: "AM" },
  { name: "Australia", code: "AU" },
  { name: "Austria", code: "AT" },
  { name: "Azerbaijan", code: "AZ" },
  { name: "Bangladesh", code: "BD" },
  { name: "Barbados", code: "BB" },
  { name: "Belarus", code: "BY" },
  { name: "Belgium", code: "BE" },
  { name: "Bermuda", code: "BM" },
  { name: "Bhutan", code: "BT" },
  { name: "Bolivia", code: "BO" },
  { name: "Bosnia and Herzegovina", code: "BA" },
  { name: "Botswana", code: "BW" },
  { name: "Brazil", code: "BR" },
  { name: "Brunei", code: "BN" },
  { name: "Bulgaria", code: "BG" },
  { name: "Chile", code: "CL" },
  { name: "China", code: "CN" },
  { name: "Colombia", code: "CO" },
  { name: "Costa Rica", code: "CR" },
  { name: "Cyprus", code: "CY" },
  { name: "Czech Republic", code: "CZ" },
  { name: "Dominican Republic", code: "DO" },
  { name: "Greece", code: "GR" },
  { name: "Guyana", code: "GY" },
  { name: "Hungary", code: "HU" },
  { name: "Jordan", code: "JO" },
  { name: "Kazakhstan", code: "KZ" },
  { name: "Kenya", code: "KE" },
  { name: "Korea, Republic of", code: "KR" },
  { name: "Kuwait", code: "KW" },
  { name: "Kyrgyzstan", code: "KG" },
  { name: "Malta", code: "MT" },
  { name: "Mauritius", code: "MU" },
  { name: "Mexico", code: "MX" },
  { name: "Moldova", code: "MD" },
  { name: "Monaco", code: "MC" },
  { name: "Mongolia", code: "MN" },
  { name: "Montenegro", code: "ME" },
  { name: "Morocco", code: "MA" },
  { name: "Mozambique", code: "MZ" },
  { name: "Myanmar", code: "MM" },
  { name: "Nepal", code: "NP" },
  { name: "Netherlands", code: "NL" },
  { name: "New Zealand", code: "NZ" },
  { name: "Nigeria", code: "NG" },
  { name: "Norway", code: "NO" },
  { name: "Peru", code: "PE" },
  { name: "Philippines", code: "PH" },
  { name: "Poland", code: "PL" },
  { name: "Portugal", code: "PT" },
  { name: "Puerto Rico", code: "PR" },
  { name: "Romania", code: "RO" },
  { name: "Russia", code: "RU" },
  { name: "Rwanda", code: "RW" },
  { name: "Saudi Arabia", code: "SA" },
  { name: "Senegal", code: "SN" },
  { name: "Serbia", code: "RS" },
  { name: "Seychelles", code: "SC" },
  { name: "Singapore", code: "SG" },
  { name: "Slovakia", code: "SK" },
  { name: "Slovenia", code: "SI" },
  { name: "Sudan", code: "SD" },
  { name: "Suriname", code: "SR" },
  { name: "Sweden", code: "SE" },
  { name: "Switzerland", code: "CH" },
  { name: "Trinidad and Tobago", code: "TT" },
  { name: "Tunisia", code: "TN" },
  { name: "Turkey", code: "TR" },
];

/** Destination countries for a World First booking (every row is international; India is excluded). */
export const WORLD_FIRST_INTERNATIONAL_DESTINATIONS: WorldFirstMasterRow[] = (() => {
  const rows = WORLD_FIRST_COUNTRY_DESTINATIONS.filter((row) => {
    const code = row.code.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(code) && code !== "IN" && !NON_COUNTRY_DESTINATION_CODES.has(code);
  });
  const codes = new Set(rows.map((row) => row.code.toUpperCase()));
  for (const extra of EXTRA_INTERNATIONAL_DESTINATIONS) {
    if (!codes.has(extra.code)) rows.push(extra);
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
})();

/** ISO-2 code of a valid World First international destination, or "" for India / unknown / city rows. */
export function worldFirstInternationalIso(value?: string | null): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const row =
    findWorldFirstMaster(WORLD_FIRST_INTERNATIONAL_DESTINATIONS, raw) ||
    findWorldFirstMaster(WORLD_FIRST_INTERNATIONAL_DESTINATIONS, worldFirstCountryIso(raw));
  return row ? row.code.toUpperCase() : "";
}

export function servicesForVendor(vendorValue?: string | null): WorldFirstMasterRow[] {
  const vendor = findWorldFirstMaster(WORLD_FIRST_VENDORS, vendorValue);
  if (!vendor) return [];
  const code = vendor.code.toUpperCase();
  const exact = WORLD_FIRST_SERVICES.filter(
    (row) => (row.vendorCode || "").toUpperCase() === code,
  );
  if (exact.length > 0) return exact;
  if (code.startsWith("DHL")) {
    return WORLD_FIRST_SERVICES.filter((row) =>
      (row.vendorCode || "").toUpperCase().startsWith("DHL"),
    );
  }
  return [];
}

export function searchWorldFirstMasters(
  rows: WorldFirstMasterRow[],
  query: string,
  vendorCode?: string,
): WorldFirstMasterRow[] {
  const scoped = vendorCode
    ? rows.filter((row) => (row.vendorCode || "").toUpperCase() === vendorCode.toUpperCase())
    : rows;
  const q = query.trim().toLowerCase();
  if (!q) return scoped;
  return scoped.filter(
    (row) =>
      row.name.toLowerCase().includes(q) ||
      row.code.toLowerCase().includes(q) ||
      (row.vendorCode || "").toLowerCase().includes(q),
  );
}

export function worldFirstMasterCode(
  rows: WorldFirstMasterRow[],
  value?: string | null,
): string {
  return findWorldFirstMaster(rows, value)?.code || (value || "").trim();
}

export function worldFirstMasterName(
  rows: WorldFirstMasterRow[],
  value?: string | null,
): string {
  return findWorldFirstMaster(rows, value)?.name || (value || "").trim();
}
