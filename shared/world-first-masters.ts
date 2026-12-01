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
