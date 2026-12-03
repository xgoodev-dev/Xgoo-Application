import { normalizePartnerCode } from "./partner-sync";

/** World First agent portal (Xpresion). Login is saved username/password or OTP — credentials are not stored in XGoo. */
export const WORLD_FIRST_XPRESION_URL = "https://xpresion.worldfirst.in/";
export const WORLD_FIRST_API_DEFAULT_BASE_URL = "https://xpresion.worldfirst.in";
/** Public door-pickup form on worldfirst.in (not the agent Xpresion console). */
export const WORLD_FIRST_PUBLIC_BOOKING_URL = "https://www.worldfirst.in/bookingnew.html";
export const WORLD_FIRST_SITE_URL = "https://www.worldfirst.in/";

export const WORLD_FIRST_API_PATHS = {
  awbEntry: "/api/v1/Awbentry/Awbentry",
  tracking: "/api/v1/Tracking/Tracking",
  cancelAwb: "/api/v1/Awbentry/CancelAWB",
  printAwb: "/api/v1/Awbentry/printawb",
  updatePerforma: "/api/v1/Awbentry/UpdatePerforma",
  login: "/api/v1/Registration/Login",
  destination: "/api/v1/AutoText/GetDestination",
} as const;

export function isWorldFirstPartner(code?: string | null, name?: string | null): boolean {
  const c = (code ?? "").trim().toUpperCase();
  if (c === "WF" || c === "WFC" || c === "WORLD FIRST" || c === "WORLDFIRST") return true;
  const n = (name ?? "").toLowerCase();
  return n.includes("world first") || n.includes("worldfirst");
}

export function worldFirstPortalUrl(partnerPortalUrl?: string | null): string {
  const configured = partnerPortalUrl?.trim();
  if (configured) return configured;
  return WORLD_FIRST_XPRESION_URL;
}

export const WORLD_FIRST_WORKFLOW = [
  { id: "open_portal", label: "Open World First Xpresion" },
  { id: "authenticate", label: "Log in (saved password or OTP)" },
  { id: "create_shipment", label: "Open shipment creation" },
  { id: "fill_sender", label: "Enter sender / shipper" },
  { id: "fill_receiver", label: "Enter consignee" },
  { id: "fill_package", label: "Enter package and weight" },
  { id: "fill_contents", label: "Enter contents and declared value" },
  { id: "review_submit", label: "Review and submit on World First" },
  { id: "capture_awb", label: "Capture AWB in XGoo" },
] as const;

export const WORLD_FIRST_API_WORKFLOW = [
  { id: "connecting", label: "Connect to World First API" },
  { id: "create_shipment", label: "Create AWB" },
  { id: "label", label: "Download Vendor AWB and Invoice" },
  { id: "wallet", label: "Check World First account balance" },
  { id: "day_end", label: "View pending AWB and manifest" },
] as const;

export type WorldFirstWorkflowStepId = (typeof WORLD_FIRST_WORKFLOW)[number]["id"];
export type WorkflowStepStatus = "pending" | "done" | "waiting";

export type BookingWorkflowStep = {
  id: string;
  label: string;
  status: WorkflowStepStatus;
};

export function worldFirstWorkflowStatus(
  eventSteps: string[],
  jobStatus?: string | null,
): BookingWorkflowStep[] {
  const seen = new Set(eventSteps);
  const loginFinished = seen.has("resume") || jobStatus === "booked";
  return WORLD_FIRST_WORKFLOW.map((step) => {
    let status: WorkflowStepStatus = "pending";
    if (seen.has(step.id)) {
      status = step.id === "authenticate" && !loginFinished ? "waiting" : "done";
    }
    if (step.id === "authenticate") {
      if (loginFinished) status = "done";
      else if (seen.has("open_portal") || seen.has("authenticate")) status = "waiting";
    }
    if (step.id === "capture_awb" && jobStatus === "booked") status = "done";
    return { id: step.id, label: step.label, status };
  });
}

export function looksLikeWorldFirstHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host.includes("worldfirst") || host.includes("xpresion") || host.includes("xpression");
}

export function worldFirstCodes(): string[] {
  return ["WF", "WFC", "WORLDFIRST"];
}

export function matchesWorldFirstCode(code: string): boolean {
  const c = normalizePartnerCode(code);
  return c === "WF" || c === "WFC" || c === "WORLD FIRST" || c === "WORLDFIRST";
}

/** USPS / UPS-style two-letter state codes (ISO 3166-2:US without country prefix). */
const US_STATE_CODES: Record<string, string> = {
  ALABAMA: "AL",
  ALASKA: "AK",
  ARIZONA: "AZ",
  ARKANSAS: "AR",
  CALIFORNIA: "CA",
  COLORADO: "CO",
  CONNECTICUT: "CT",
  DELAWARE: "DE",
  "DISTRICT OF COLUMBIA": "DC",
  FLORIDA: "FL",
  GEORGIA: "GA",
  HAWAII: "HI",
  IDAHO: "ID",
  ILLINOIS: "IL",
  INDIANA: "IN",
  IOWA: "IA",
  KANSAS: "KS",
  KENTUCKY: "KY",
  LOUISIANA: "LA",
  MAINE: "ME",
  MARYLAND: "MD",
  MASSACHUSETTS: "MA",
  MICHIGAN: "MI",
  MINNESOTA: "MN",
  MISSISSIPPI: "MS",
  MISSOURI: "MO",
  MONTANA: "MT",
  NEBRASKA: "NE",
  NEVADA: "NV",
  "NEW HAMPSHIRE": "NH",
  "NEW JERSEY": "NJ",
  "NEW MEXICO": "NM",
  "NEW YORK": "NY",
  "NORTH CAROLINA": "NC",
  "NORTH DAKOTA": "ND",
  OHIO: "OH",
  OKLAHOMA: "OK",
  OREGON: "OR",
  PENNSYLVANIA: "PA",
  "RHODE ISLAND": "RI",
  "SOUTH CAROLINA": "SC",
  "SOUTH DAKOTA": "SD",
  TENNESSEE: "TN",
  TEXAS: "TX",
  UTAH: "UT",
  VERMONT: "VT",
  VIRGINIA: "VA",
  WASHINGTON: "WA",
  "WEST VIRGINIA": "WV",
  WISCONSIN: "WI",
  WYOMING: "WY",
  "PUERTO RICO": "PR",
};

/** Canada province / territory codes (ISO 3166-2:CA). */
const CA_PROVINCE_CODES: Record<string, string> = {
  ALBERTA: "AB",
  "BRITISH COLUMBIA": "BC",
  MANITOBA: "MB",
  "NEW BRUNSWICK": "NB",
  "NEWFOUNDLAND AND LABRADOR": "NL",
  "NEWFOUNDLAND": "NL",
  "NORTHWEST TERRITORIES": "NT",
  "NOVA SCOTIA": "NS",
  NUNAVUT: "NU",
  ONTARIO: "ON",
  "PRINCE EDWARD ISLAND": "PE",
  QUEBEC: "QC",
  SASKATCHEWAN: "SK",
  YUKON: "YT",
  "YUKON TERRITORY": "YT",
};

/**
 * UPS / World First vendor label creation needs ConsigneeState as a 2-letter code for US and Canada.
 * Full names like "California" silently skip ForwardingNo / Vendor AWB on Xpresion.
 */
export function normalizeVendorProvinceCode(
  state: string | null | undefined,
  countryCode: string | null | undefined,
): string {
  const raw = String(state || "").trim();
  if (!raw) return "";
  const country = String(countryCode || "").trim().toUpperCase();
  const upper = raw.toUpperCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  if (/^[A-Z]{2}$/.test(upper)) return upper;

  if (country === "US" || country === "USA" || country === "UNITED STATES") {
    return US_STATE_CODES[upper] || raw;
  }
  if (country === "CA" || country === "CANADA") {
    return CA_PROVINCE_CODES[upper] || raw;
  }
  return raw;
}
