import fs from "fs";
import path from "path";
import { sql } from "drizzle-orm";
import type { Shipment } from "@shared/schema";
import {
  WORLD_FIRST_API_DEFAULT_BASE_URL,
  WORLD_FIRST_API_PATHS,
  normalizeVendorProvinceCode,
} from "@shared/world-first";
import {
  formatWorldFirstItemDescription,
  normalizeWorldFirstHsn,
  searchWorldFirstCatalog,
  sortWorldFirstItemsFoodFirst,
  stripWorldFirstGiftDescription,
} from "@shared/world-first-hsn";
import {
  findWorldFirstMaster,
  worldFirstCountryIso,
  worldFirstInternationalIso,
  worldFirstMasterCode,
  worldFirstMasterName,
  WORLD_FIRST_DESTINATIONS,
  WORLD_FIRST_PRODUCTS,
  WORLD_FIRST_SERVICES,
  WORLD_FIRST_STATIONS,
  WORLD_FIRST_VENDORS,
} from "@shared/world-first-masters";
import { db } from "../db";
import { parseShipmentPackages } from "@shared/document-template";

export interface WorldFirstConfig {
  baseUrl: string;
  userId: string;
  password: string;
  product: string;
  vendor: string;
  service: string;
}

export function getWorldFirstConfigFromEnv(): WorldFirstConfig | null {
  const userId = process.env.WORLD_FIRST_API_USERNAME?.trim();
  const password = process.env.WORLD_FIRST_API_PASSWORD?.trim();
  if (!userId || !password) return null;
  return {
    baseUrl: (process.env.WORLD_FIRST_API_BASE_URL?.trim() || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(
      /\/$/,
      "",
    ),
    userId,
    password,
    product: process.env.WORLD_FIRST_PRODUCT?.trim() || "",
    vendor: process.env.WORLD_FIRST_VENDOR?.trim() || "",
    service: process.env.WORLD_FIRST_SERVICE?.trim() || "",
  };
}

export function worldFirstConfigPublicStatus() {
  const config = getWorldFirstConfigFromEnv();
  return {
    configured: !!config,
    baseUrl: config?.baseUrl ?? null,
    hasProduct: Boolean(config?.product),
    hasVendor: Boolean(config?.vendor),
    hasService: Boolean(config?.service),
    product: config?.product || null,
    vendor: config?.vendor || null,
    service: config?.service || null,
    clientId: config?.userId || null,
  };
}

let columnsReady: Promise<void> | null = null;

export function ensureWorldFirstShipmentColumns(): Promise<void> {
  if (!columnsReady) {
    columnsReady = (async () => {
      await db.execute(sql`
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_product varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_vendor varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS partner_service varchar(100);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_code varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_code varchar(20);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS sender_contact_name varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS receiver_contact_name varchar(255);
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS import_source varchar(30) NOT NULL DEFAULT 'hub';
      `);
    })().catch((error) => {
      columnsReady = null;
      throw error;
    });
  }
  return columnsReady;
}

function digits(value: string | null | undefined): string {
  return (value || "").replace(/\D/g, "");
}

function phone10(value: string | null | undefined): string {
  const d = digits(value);
  const last10 = d.slice(-10);
  // All-zero placeholders break UPS vendor-label creation.
  if (!last10 || /^0+$/.test(last10)) return "";
  return last10;
}

/** Expand common India state abbreviations so portal/API shipper state matches Xpresion. */
function expandIndiaState(state: string | null | undefined): string {
  const raw = String(state || "").trim();
  if (!raw) return "";
  const key = raw.toUpperCase().replace(/\./g, "").trim();
  const map: Record<string, string> = {
    AP: "ANDHRA PRADESH",
    TS: "TELANGANA",
    TG: "TELANGANA",
    KA: "KARNATAKA",
    MH: "MAHARASHTRA",
    TN: "TAMIL NADU",
    KL: "KERALA",
    GJ: "GUJARAT",
    RJ: "RAJASTHAN",
    DL: "DELHI",
    UP: "UTTAR PRADESH",
    WB: "WEST BENGAL",
    OR: "ODISHA",
    OD: "ODISHA",
    PB: "PUNJAB",
    HR: "HARYANA",
    MP: "MADHYA PRADESH",
  };
  return map[key] || raw;
}

function looksLikeCountryName(value: string | null | undefined): boolean {
  const v = String(value || "").trim();
  if (!v) return false;
  if (findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, v)) return true;
  return /^(UNITED STATES|USA|U\.S\.A\.|INDIA|CANADA|UNITED KINGDOM|UAE|AUSTRALIA)(\s*\([A-Z]{2}\))?$/i.test(
    v,
  );
}

function splitAddress(address: string | null | undefined): { line1: string; line2: string } {
  const raw = (address || "").trim();
  if (!raw) return { line1: "", line2: "" };
  const comma = raw.indexOf(",");
  if (comma > 8 && comma < 80) {
    return { line1: raw.slice(0, comma).trim(), line2: raw.slice(comma + 1).trim() };
  }
  if (raw.length > 80) {
    return { line1: raw.slice(0, 80).trim(), line2: raw.slice(80).trim() };
  }
  return { line1: raw, line2: "" };
}

function num(value: unknown, fallback = "0"): string {
  const n = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? String(n) : fallback;
}

function countryCode(value: string | null | undefined, fallback = "IN"): string {
  const v = (value || "").trim().toUpperCase();
  if (!v) return fallback;
  // WF master uses UK / IND / USA in places; UPS and the API want ISO-2 (GB / IN / US).
  const masterIso = worldFirstCountryIso(v);
  if (masterIso) return masterIso;
  if (/^[A-Z]{2}$/.test(v)) return v;
  const map: Record<string, string> = {
    INDIA: "IN",
    USA: "US",
    "UNITED STATES": "US",
    "UNITED STATES OF AMERICA": "US",
    UK: "GB",
    "UNITED KINGDOM": "GB",
    CANADA: "CA",
    AUSTRALIA: "AU",
    UAE: "AE",
    GERMANY: "DE",
    FRANCE: "FR",
    SINGAPORE: "SG",
    "SAUDI ARABIA": "SA",
    QATAR: "QA",
    KUWAIT: "KW",
    OMAN: "OM",
    "NEW ZEALAND": "NZ",
    ITALY: "IT",
    NETHERLANDS: "NL",
    IRELAND: "IE",
    MALAYSIA: "MY",
    JAPAN: "JP",
    "SOUTH AFRICA": "ZA",
    "HONG KONG": "HK",
    CHINA: "CN",
    BANGLADESH: "BD",
    NEPAL: "NP",
    "SRI LANKA": "LK",
  };
  const stripped = v.replace(/\s*\([A-Z]{2}\)$/, "").trim();
  const local =
    findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, v) ||
    findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, stripped);
  if (local && /^[A-Z]{2}$/.test(local.code)) return local.code;
  const paren = v.match(/\(([A-Z]{2})\)$/);
  if (paren) return paren[1];
  return map[v] || map[stripped] || fallback;
}

function portalDate(value: string | null | undefined): string {
  const raw = (value || "").trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [yyyy, mm, dd] = raw.split("-");
    return `${dd}/${mm}/${yyyy}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
}

/** World First rejects DocumentType GSTIN when the number is not exactly 15 chars. */
function isWorldFirstGstin(value: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value) || /^[0-9A-Z]{15}$/.test(value);
}

function isWorldFirstAadhaar(value: string): boolean {
  return /^\d{12}$/.test(value);
}

/**
 * Hub stores KYC/doc no. in `shipment.gstin` (form mirrors Document No. into gstin).
 * Infer DocumentType from the value so Aadhaar is not sent as GSTIN (Normal).
 */
function resolveWorldFirstShipperDocument(shipment: Shipment): {
  documentType: string;
  documentNumber: string;
  gstin: string;
} {
  const raw = (shipment.gstin || "").trim();
  const compact = raw.replace(/\s+/g, "").toUpperCase();
  const digits = raw.replace(/\D/g, "");

  if (compact && isWorldFirstGstin(compact)) {
    return {
      documentType: "GSTIN (Normal)",
      documentNumber: compact,
      gstin: compact,
    };
  }
  if (digits && isWorldFirstAadhaar(digits)) {
    return {
      documentType: "Aadhaar Number",
      documentNumber: digits,
      gstin: "",
    };
  }
  if (shipment.isDemo) {
    return {
      documentType: "Aadhaar Number",
      documentNumber: "123456789012",
      gstin: "",
    };
  }
  if (raw) {
    // Non-GSTIN leftover (short/partial) — never claim GSTIN (Normal).
    return {
      documentType: "Aadhaar Number",
      documentNumber: digits || raw,
      gstin: "",
    };
  }
  return {
    documentType: "Aadhaar Number",
    documentNumber: "",
    gstin: "",
  };
}

function partyPayload(kind: "shipper" | "consignee", shipment: Shipment) {
  const isShipper = kind === "shipper";
  const name = (isShipper ? shipment.senderName : shipment.receiverName) || "";
  const contact =
    (isShipper ? shipment.senderContactName : shipment.receiverContactName) || name;
  const rawAddress = (isShipper ? shipment.senderAddress : shipment.receiverAddress) || "";
  const line2Extra = isShipper ? shipment.senderAddressLine2 : shipment.receiverAddressLine2;
  // Hub/partner-sync sometimes parks the destination country in address/city — don't send that to UPS.
  const address = looksLikeCountryName(rawAddress) ? "" : rawAddress;
  const lines = splitAddress(address);
  const line2 = [lines.line2, line2Extra].filter((part) => (part || "").trim()).join(", ");
  let city = (isShipper ? shipment.senderCity : shipment.receiverCity) || "";
  if (!isShipper && looksLikeCountryName(city)) city = "";
  const state = (isShipper ? shipment.senderState : shipment.receiverState) || "";
  const pin =
    (isShipper ? shipment.senderPincode : shipment.receiverPincode) ||
    "";
  const mobile =
    phone10(isShipper ? shipment.senderPhone : shipment.receiverPhone) ||
    phone10(isShipper ? shipment.senderAlternatePhone : shipment.receiverAlternatePhone);
  const telephone =
    phone10(isShipper ? shipment.senderAlternatePhone : shipment.receiverAlternatePhone) || mobile;
  const email = (isShipper ? shipment.senderEmail : shipment.receiverEmail) || "";
  const country = (
    isShipper ? shipment.senderCountry : shipment.receiverCountry || shipment.destinationCountry
  ) || "INDIA";
  const countryIso = countryCode(country, country.toUpperCase() || "IN");
  return {
    Name: name,
    ContactName: contact,
    CompanyName: name,
    Company: name,
    Address1: lines.line1 || address || "",
    Address2: line2,
    City: city,
    State: isShipper ? expandIndiaState(state) : state,
    Pincode: pin,
    Pin: pin,
    Mobile: mobile,
    Telephone: telephone,
    Phone: mobile || telephone,
    Email: email,
    Country: countryIso,
    GSTIN: isShipper ? resolveWorldFirstShipperDocument(shipment).gstin : "",
  };
}

export function buildWorldFirstAwbBody(shipment: Shipment, config: WorldFirstConfig): Record<string, unknown> {
  const shipperDoc = resolveWorldFirstShipperDocument(shipment);
  const shipper = partyPayload("shipper", shipment);
  const consignee = partyPayload("consignee", shipment);
  const pieces = Math.max(1, shipment.numberOfPieces ?? 1);
  const weight = num(shipment.chargeableWeight ?? shipment.weight, "0.5");
  const actual = num(shipment.weight, weight);
  const length = num(shipment.length, "10");
  const width = num(shipment.width, "10");
  const height = num(shipment.height, "10");
  const declared = num(shipment.declaredValue, "0");
  const productRows = performaLines(shipment, declared, actual);
  const performaTotal = productRows.reduce((sum, row) => {
    const amount = Number.parseFloat(String(row.Amount || row.Rate || "0"));
    return sum + (Number.isFinite(amount) ? amount : 0);
  }, 0);
  // APIDoc: ShipmentValue is required for SPX. Use the stronger of declared vs performa total
  // so a tiny declared value does not block UPS vendor-label creation.
  const declaredNum = Number.parseFloat(declared);
  const value =
    performaTotal > 0 && (!(Number.isFinite(declaredNum) && declaredNum > 0) || performaTotal > declaredNum)
      ? String(performaTotal)
      : Number.isFinite(declaredNum) && declaredNum > 0
        ? declared
        : declared;
  const productDescriptions = productRows.map((row) => row.Description).filter(Boolean).join(", ");
  const rawContents = (shipment.contentDescription || "").trim();
  const contents = (
    (!rawContents || /^world first shipment$/i.test(rawContents) ? productDescriptions : rawContents) ||
    productDescriptions ||
    "General goods"
  ).trim();
  const product = worldFirstMasterCode(WORLD_FIRST_PRODUCTS, shipment.partnerProduct || config.product);
  const vendor = worldFirstMasterCode(WORLD_FIRST_VENDORS, shipment.partnerVendor || config.vendor);
  const service =
    worldFirstMasterName(WORLD_FIRST_SERVICES, shipment.partnerService || config.service) ||
    (shipment.serviceType === "air" ? "AIR" : "SURFACE");
  // Portal txtRefer uses channel/customer ref (e.g. WF696). Prefer that when present.
  const customerRefNo = (
    shipment.channelOrderId ||
    shipment.bookingNumber ||
    shipment.xgooOrderId ||
    shipment.id
  )
    .toString()
    .trim()
    .slice(0, 30);
  const originMatch =
    findWorldFirstMaster(WORLD_FIRST_STATIONS, shipment.originCode) ||
    findWorldFirstMaster(WORLD_FIRST_STATIONS, shipment.senderCity);
  const originName = originMatch?.name || (shipment.senderCity || "").trim();
  const originCode = originMatch?.code || (shipment.originCode || "").trim();
  const destCountry =
    worldFirstInternationalIso(shipment.destinationCode) ||
    worldFirstInternationalIso(shipment.destinationCountry) ||
    countryCode(shipment.destinationCode || shipment.destinationCountry || consignee.Country, "IN");
  // UPS needs 2-letter ConsigneeState (CA not California) or Vendor AWB / ForwardingNo never issues.
  const consigneeState = normalizeVendorProvinceCode(String(consignee.State || ""), destCountry);
  // Keep Add2 as a real street/locality line (API truncates ~30 chars). Don't stuff country here.
  const consigneeAdd2 = String(consignee.Address2 || consignee.City || "").trim().slice(0, 30);
  const { documentType, documentNumber } = shipperDoc;
  // Portal stores CSB4 / CSB5 without a space — "CSB 4" never matches their vendor hooks.
  const csbType =
    (shipment.customsDocumentType || "").toLowerCase() === "csb5" ? "CSB5" : "CSB4";
  const weight3 = Number.parseFloat(actual);
  const weightFmt = Number.isFinite(weight3) ? weight3.toFixed(3) : "0.500";
  const fallbackHsn =
    firstProductHsn(shipment) ||
    normalizeWorldFirstHsn(searchWorldFirstCatalog(contents, 1)[0]?.hsn) ||
    "9804900000";
  const performaSource = productRows.length > 0
    ? productRows
    : [
        {
          Description: contents,
          Quantity: String(pieces),
          Weight: actual,
          HSN: fallbackHsn,
          Rate: value,
          Amount: value,
        },
      ];
  const performa = performaSource.map((row, index) => {
    const rawDescription = String(row.Description || row.description || contents || "").trim();
    const hsn =
      normalizeWorldFirstHsn(String(row.HSN || row.hsn || "")) ||
      fallbackHsn;
    return {
      BoxNo: `Box-${index + 1}`,
      Description: formatWorldFirstItemDescription(rawDescription, hsn) || rawDescription,
      HSNCode: hsn,
      Quantity: row.Quantity || "1",
      Unit: "PCS",
      Rate: row.Rate || row.Amount || value,
      Amount: row.Amount || value,
      Weight: row.Weight || actual,
      PerformaIGST: "0",
      PerformaIGSTAmount: "0",
    };
  });

  return {
    UserID: config.userId,
    Password: config.password,
    CustomerCode: config.userId,
    CustomerRefNo: customerRefNo || config.userId,
    OriginName: originCode || originName || "HYD",
    // World First is international only (see WORLD_FIRST_INTERNATIONAL_ONLY): destination is the ISO-2 country.
    DestinationName: destCountry,
    ShipperName: shipper.Name,
    ShipperContact: shipper.ContactName || shipper.Name,
    ShipperAdd1: String(shipper.Address1 || "").slice(0, 30),
    ShipperAdd2: String(shipper.Address2 || "").slice(0, 30),
    ShipperCity: shipper.City,
    ShipperState: shipper.State,
    ShipperPin: shipper.Pincode,
    ShipperTelno: shipper.Telephone,
    ShipperMobile: shipper.Mobile,
    ShipperEmail: shipper.Email,
    DocumentType: documentType,
    DocumentNumber: String(documentNumber || "").slice(0, 15),
    ConsigneeName: consignee.Name,
    ConsigneeContact: consignee.ContactName || consignee.Name,
    ConsigneeAdd1: String(consignee.Address1 || "").slice(0, 30),
    ConsigneeAdd2: consigneeAdd2.slice(0, 30),
    ConsigneeCity: consignee.City,
    ConsigneeState: consigneeState,
    ConsigneePin: consignee.Pincode,
    ConsigneeTelno: consignee.Telephone,
    ConsigneeMobile: consignee.Mobile,
    ConsigneeEmail: consignee.Email,
    ConsigneeDocumentType: shipment.isDemo ? "Pan Number" : "",
    ConsigneeDocumentNumber: shipment.isDemo ? "1234567890" : "",
    Instruction: shipment.isDemo ? "XGoo test booking — do not dispatch" : "",
    VendorName: vendor,
    ServiceName: service,
    ProductCode: product,
    Dox_Spx: product === "DOX" ? "DOX" : "SPX",
    Pieces: String(pieces),
    Weight: weightFmt,
    Content: contents,
    Currency: shipment.currency || "INR",
    ShipmentValue: value,
    CODAmount: "0.00",
    CSBType: csbType,
    // Working portal UPS gift bookings leave terms blank; Hub defaults DAP which skips Vendor AWB.
    TermofInvoice: csbType === "CSB4" ? "" : (shipment.incoTerms || "").trim(),
    InvoiceNo: shipment.invoiceNumber || shipment.bookingNumber,
    InvoiceDate: portalDate(shipment.invoiceDate || shipment.orderDate),
    // APIDoc sample sets CompanyCode to the same vendor code used in VendorName.
    CompanyCode: vendor || config.userId,
    // CSB 5 is the commercial export channel on Xpresion; CSB 4 is gift / sample.
    IsCommercial: csbType === "CSB5" ? 1 : 0,
    IsMedical: /MEDIC/i.test(`${vendor} ${service}`) ? 1 : 0,
    OTP: "123456",
    LSPType: "I",
    RequiredPerforma: "y",
    RequiredLable: "y",
    KYCDocumentType: documentType,
    KYCImage: "",
    ImageType: "PDF",
    ExportReason: shipment.shipmentPurpose || "UNSOLICITED GIFT - NOT FOR SALE",
    KYCImage1: "",
    ImageType1: "PDF",
    EAWBNO: "",
    EAWBDate: "",
    EAWBExpDate: "",
    Dimensions: dimensionRows(shipment, { weightFmt, length, width, height }),
    Performa: performa,
    additionalInfo: {
      discount: "0.00",
      Freight_Charges: num(shipment.shippingCharges, "0"),
      Insurance: "0.00",
      Other_charges: num(shipment.giftwrapCharges, "0"),
      SpecifyCharges: "0",
    },
    Buyerdetails: {
      DestinationCode: destCountry,
      Name: consignee.Name,
      Person: consignee.Name,
      Address1: consignee.Address1,
      Address2: consigneeAdd2.slice(0, 30),
      PinCode: consignee.Pincode,
      City: consignee.City,
      State: consigneeState,
      Telephone: consignee.Telephone,
      Mobile: consignee.Mobile,
      Email: consignee.Email,
      countryCode: destCountry,
      IECNo: shipment.iec || "",
    },
    ManifestGstDetails: {
      GST_Invoice: "0",
      LUTIGST: "N",
      TotalIGST: "0.00",
      BankADCode: "",
      BankAccount: "",
      BankIFSC: "",
      LUTNumber: "",
      ExchangeRate: "0.00",
      // Working portal UPS bookings leave Firm/Format empty for gift CSB4.
      Firm: "",
      NFEI: "1",
      PayofIGST: "0",
      ECommerce: "0",
      MEISScheme: "0",
      Format: "",
      IECNo: shipment.iec || "",
      LUTIssueDate: "",
      LUTTillDate: "",
    },
    // Present in official CreateshipmentRequest — omit/null can skip vendor-label hooks.
    fedexSpecial: {
      chkDangerousgd: "",
      Dangergd: "",
      chkDryIce: "",
      Totalwt: "",
      chkSatdelv: "0",
      satddil: "",
      chkAlcohol: "0",
      AlcoholPck: "",
      AlcoholCnt: "",
      FdxBillShipmentTo: "",
      ShipmentChargesAccountNo: "",
      fdxPaidBy: "",
      DutiesPaymentAccountNo: "",
      bsobroker: {
        chkBSOBroker: "0",
        bsobrokername: "",
        bsocontactname: "",
        country_code: "",
        bso_address1: "",
        bso_statecode: "",
        bso_city: "",
        bso_postalcode: "",
        bso_phoneno: "",
      },
    },
    upsSpecial: {
      chkInsuCvrg: "",
      Insurance_value: "",
      UPSBillShipmentTo: "",
      UPSShipmentChargesAccountNo: "",
      UPSPostalCode: "",
      UPSCountryCode: "",
    },
  };
}

/**
 * Xpresion Dimensions has one row per piece (ActualWeight + L/W/H, no piece count), like the
 * portal's Pieces Details grid. Expand Hub's box rows (weight is per piece) so a 3 × 2 kg box
 * sends three 2 kg rows instead of one row with the largest box's dimensions.
 */
function dimensionRows(
  shipment: Shipment,
  fallback: { weightFmt: string; length: string; width: string; height: string },
): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  for (const pkg of parseShipmentPackages(shipment.packages)) {
    const weight = Number.parseFloat(String(pkg.weight ?? ""));
    const l = Number.parseFloat(String(pkg.length ?? ""));
    const w = Number.parseFloat(String(pkg.width ?? ""));
    const h = Number.parseFloat(String(pkg.height ?? ""));
    const hasWeight = Number.isFinite(weight) && weight > 0;
    const hasDims = [l, w, h].every((n) => Number.isFinite(n) && n > 0);
    if (!hasWeight && !hasDims) continue;
    const count = Math.max(1, Number.parseInt(String(pkg.numberOfPieces ?? "1"), 10) || 1);
    for (let i = 0; i < count && rows.length < 100; i++) {
      rows.push({
        ActualWeight: hasWeight ? weight.toFixed(3) : "0.000",
        Vol_WeightL: hasDims ? String(l) : fallback.length,
        Vol_WeightW: hasDims ? String(w) : fallback.width,
        Vol_WeightH: hasDims ? String(h) : fallback.height,
      });
    }
  }
  if (rows.length > 0) return rows;
  return [
    {
      ActualWeight: fallback.weightFmt,
      Vol_WeightL: fallback.length,
      Vol_WeightW: fallback.width,
      Vol_WeightH: fallback.height,
    },
  ];
}

/** "" when the shipment is headed to a World First international destination, else the reason. */
export function worldFirstDestinationProblem(shipment: Shipment): string {
  const iso =
    worldFirstInternationalIso(shipment.destinationCode) ||
    worldFirstInternationalIso(shipment.destinationCountry) ||
    worldFirstInternationalIso(shipment.receiverCountry);
  if (iso) return "";
  return "World First books international shipments only. Set the consignee destination to a country outside India, or book this shipment with Delhivery.";
}

function firstProductHsn(shipment: Shipment): string | null {
  const products = Array.isArray(shipment.products) ? shipment.products : [];
  for (const row of products) {
    if (!row || typeof row !== "object") continue;
    const hsn = normalizeWorldFirstHsn(String((row as { hsn?: string }).hsn ?? ""));
    if (hsn) return hsn;
  }
  return null;
}

function performaLines(shipment: Shipment, fallbackValue: string, fallbackWeight: string) {
  const products = Array.isArray(shipment.products) ? shipment.products : [];
  const lines: Array<Record<string, string>> = [];
  for (const row of products) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const name = stripWorldFirstGiftDescription(String(rec.name || ""));
    if (!name) continue;
    const qty = Math.max(1, Number.parseFloat(String(rec.units ?? "1")) || 1);
    const price = Number.parseFloat(String(rec.unitPrice ?? "0")) || 0;
    const discount = Number.parseFloat(String(rec.discount ?? "0")) || 0;
    const amount = Math.max(0, qty * price - discount);
    const weight = Number.parseFloat(String(rec.weight ?? "0")) || 0;
    const hsn =
      normalizeWorldFirstHsn(String(rec.hsn || "")) ||
      firstProductHsn(shipment) ||
      normalizeWorldFirstHsn(searchWorldFirstCatalog(name, 1)[0]?.hsn) ||
      "9804900000";
    lines.push({
      Description: formatWorldFirstItemDescription(name, hsn),
      name,
      hsn,
      Quantity: String(qty),
      Weight: String(weight || fallbackWeight),
      Packages: String(qty),
      HSN: hsn,
      Rate: String(price),
      Amount: String(amount || fallbackValue),
      InvoiceValue: String(amount || fallbackValue),
    });
  }
  return sortWorldFirstItemsFoodFirst(lines).map(({ name: _name, hsn: _hsn, ...line }) => line);
}

async function worldFirstPost(
  config: WorldFirstConfig,
  apiPath: string,
  body: Record<string, unknown>,
): Promise<{ status: number; parsed: Record<string, unknown> }> {
  const res = await fetch(`${config.baseUrl}${apiPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  try {
    return { status: res.status, parsed: JSON.parse(text) as Record<string, unknown> };
  } catch {
    throw new Error(`World First returned invalid JSON (${res.status}): ${text.slice(0, 200)}`);
  }
}

function responseBag(parsed: Record<string, unknown>): Record<string, unknown> {
  const inner = parsed.Response;
  if (inner && typeof inner === "object") return inner as Record<string, unknown>;
  return parsed;
}

function errorList(bag: Record<string, unknown>): string {
  const errors = bag.Error;
  if (Array.isArray(errors)) {
    return errors
      .map((row) =>
        typeof row === "string"
          ? row
          : String((row as { Description?: string })?.Description || ""),
      )
      .filter(Boolean)
      .join(" • ");
  }
  return String(bag.ExceptionMessage || bag.ErrorDisc || bag.APIError || bag.Message || "").trim();
}

function isSuccess(bag: Record<string, unknown>): boolean {
  const status = String(bag.Status || "").toLowerCase();
  const code = String(bag.ResponseCode || "");
  const errorCode = String(bag.ErrorCode ?? bag.StatusCode ?? "");
  return status === "success" || code === "RT01" || errorCode === "0";
}

function extractAwb(bag: Record<string, unknown>): string {
  return String(bag.AWBNo || bag.ForwardingNo || bag.ForwardingNo1 || "").trim();
}

export async function checkWorldFirstDestination(
  config: WorldFirstConfig,
  query: string,
): Promise<{ ok: boolean; label: string | null; code: string | null; message: string }> {
  const q = query.trim();
  if (!q) return { ok: false, label: null, code: null, message: "Choose a destination country." };
  try {
    const { parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.destination, {
      UserID: config.userId,
      Password: config.password,
      DestinationName: q,
      SearchText: q,
      Prefix: q,
    });
    const bag = responseBag(parsed);
    const rows = (
      Array.isArray(bag.Data)
        ? bag.Data
        : Array.isArray(bag.Destination)
          ? bag.Destination
          : Array.isArray(parsed)
            ? parsed
            : []
    ) as Array<Record<string, unknown>>;
    const labels = rows
      .map((row) => ({
        name: String(row.DestinationName || row.Name || row.DestinationCode || row.Code || "").trim(),
        code: String(row.DestinationCode || row.Code || "").trim(),
      }))
      .filter((row) => row.name);
    const hit =
      labels.find((row) => row.name.toUpperCase() === q.toUpperCase() || row.code.toUpperCase() === q.toUpperCase()) ||
      labels.find((row) => row.name.toUpperCase().includes(q.toUpperCase())) ||
      labels[0];
    if (hit) {
      const local = findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, hit.code || hit.name);
      return {
        ok: true,
        label: hit.name,
        code: local?.code || hit.code || null,
        message: `World First destination ${hit.name}`,
      };
    }
  } catch {
    /* fall through to portal master */
  }
  const mapped = /^[A-Z]{2}$/.test(q.toUpperCase()) ? q.toUpperCase() : countryCode(q, "");
  const local =
    findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, q) ||
    (mapped.length === 2 ? findWorldFirstMaster(WORLD_FIRST_DESTINATIONS, mapped) : undefined) ||
    WORLD_FIRST_DESTINATIONS.find(
      (row) =>
        row.name.toLowerCase().includes(q.toLowerCase()) ||
        (mapped.length === 2 && row.code.toUpperCase() === mapped),
    );
  if (local) {
    return {
      ok: true,
      label: `${local.name} (${local.code})`,
      code: local.code,
      message: `World First destination ${local.name} (${local.code})`,
    };
  }
  return { ok: false, label: null, code: null, message: `World First has no destination for ${q}.` };
}

export async function pingWorldFirstApi(
  config: WorldFirstConfig,
): Promise<{ ok: boolean; message: string }> {
  try {
    const { parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.tracking, {
      UserID: config.userId,
      Password: config.password,
      AWBNo: "XGOO-PING",
    });
    const bag = responseBag(parsed);
    const message = errorList(bag);
    if (/invalid userid and password/i.test(message)) {
      return { ok: false, message: "World First rejected the UserID or password in .env." };
    }
    return {
      ok: true,
      message: `World First API reachable at ${config.baseUrl}. Tracking accepted the credentials.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not reach World First.",
    };
  }
}

export interface WorldFirstCreateResult {
  awb: string;
  forwardingNo: string | null;
  labelUrl?: string;
  raw: unknown;
}

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Vendor AWB (ForwardingNo / UPS label) is often filled just after create — poll printawb briefly. */
async function waitForWorldFirstVendorLabel(
  config: WorldFirstConfig,
  awb: string,
): Promise<{ forwardingNo: string | null; labelUrl: string | null }> {
  let forwardingNo: string | null = null;
  let labelUrl: string | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await wait(1500 * attempt);
    try {
      const printed = await printWorldFirstAwb(config, awb);
      labelUrl = printed.labelUrl || labelUrl;
      forwardingNo = printed.forwardingNo || forwardingNo;
      if (forwardingNo) break;
    } catch {
      /* keep trying — vendor label may not be ready yet */
    }
  }
  return { forwardingNo, labelUrl };
}

export async function createWorldFirstShipment(
  config: WorldFirstConfig,
  shipment: Shipment,
): Promise<WorldFirstCreateResult> {
  const body = buildWorldFirstAwbBody(shipment, config);
  const { status, parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.awbEntry, body);
  const bag = responseBag(parsed);
  const awb = extractAwb(bag);
  if (status >= 500 || !isSuccess(bag) || !awb) {
    const detail = errorList(bag) || `HTTP ${status}`;
    throw new Error(
      `World First did not create the AWB: ${detail}. Check Product, Vendor and Service match Xpresion AWB Entry.`,
    );
  }

  let labelUrl: string | undefined;
  let forwardingNo = String(bag.ForwardingNo || bag.ForwardingNo1 || "").trim() || null;
  const apiStatus = String(bag.APIStatus || "").trim();
  const apiError = String(bag.APIError || "").trim();
  console.warn(
    `[world-first] create AWB ${awb}`,
    JSON.stringify({
      APIStatus: apiStatus || null,
      APIError: apiError || null,
      ForwardingNo: forwardingNo,
      RefNo: bag.RefNo || null,
      ResponseCode: bag.ResponseCode || null,
    }),
  );
  if (apiError || (/fail/i.test(apiStatus) && !forwardingNo)) {
    console.warn(
      `[world-first] AWB ${awb} created but vendor API reported:`,
      apiStatus || "(no status)",
      apiError || "(no error)",
    );
  }

  const embedded = String(bag.Pdfdownload || bag.Label || "").trim();
  if (embedded) {
    labelUrl = (await saveWorldFirstPdf(awb, embedded)) || undefined;
    const invoiceB64 = String(bag.Performa || "").trim();
    if (invoiceB64 && invoiceB64 !== embedded) {
      await saveWorldFirstPdf(awb, invoiceB64, "-invoice");
    }
  }

  if (!forwardingNo || !labelUrl) {
    const waited = await waitForWorldFirstVendorLabel(config, awb);
    forwardingNo = forwardingNo || waited.forwardingNo;
    labelUrl = labelUrl || waited.labelUrl || undefined;
  }

  return {
    awb,
    forwardingNo,
    labelUrl,
    raw: parsed,
  };
}

export interface WorldFirstTrackScan {
  status: string;
  location: string | null;
  at: string | null;
}

export interface WorldFirstTrackResult {
  awb: string;
  status: string;
  origin: string | null;
  destination: string | null;
  originCountry: string | null;
  destinationCountry: string | null;
  shipperName: string | null;
  consigneeName: string | null;
  refNo: string | null;
  serviceName: string | null;
  vendor: string | null;
  vendorAwb: string | null;
  weight: string | null;
  bookingDate: string | null;
  scans: WorldFirstTrackScan[];
  raw: unknown;
}

function trackText(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}

export async function trackWorldFirstShipment(
  config: WorldFirstConfig,
  awb: string,
): Promise<WorldFirstTrackResult> {
  const { parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.tracking, {
    UserID: config.userId,
    Password: config.password,
    AWBNo: awb.trim(),
  });
  const bag = responseBag(parsed);
  if (!isSuccess(bag)) {
    throw new Error(errorList(bag) || "World First tracking failed.");
  }
  const rows = (bag.Tracking as Array<Record<string, unknown>> | undefined) ?? [];
  const head = rows[0] ?? {};
  const events = (bag.Events as Array<Record<string, unknown>> | undefined) ?? [];
  return {
    awb: String(head.AWBNo || awb),
    status: String(head.Status || "Unknown"),
    origin: trackText(head.Origin),
    destination: trackText(head.Destination),
    originCountry: trackText(head.Origin_Country),
    destinationCountry: trackText(head.Destination_Country),
    shipperName: trackText(head.Shipper_Name),
    consigneeName: trackText(head.Consignee),
    refNo: trackText(head.RefNo),
    serviceName: trackText(head.ServiceName),
    vendor: trackText(head.VendorName) || trackText(head.Vendor_Code),
    vendorAwb: trackText(head.VendorAWBNo1) || trackText(head.VendorAWBNo2) || trackText(head.ForwardingNo),
    weight: trackText(head.Weight),
    bookingDate: trackText(head.BookingDate1) || trackText(head.BookingDate),
    scans: events.map((event) => ({
      status: String(event.Status || ""),
      location: (event.Location as string) || null,
      at: [event.EventDate1 || event.EventDate, event.EventTime1 || event.EventTime]
        .filter(Boolean)
        .join(" "),
    })),
    raw: parsed,
  };
}

export async function cancelWorldFirstAwb(config: WorldFirstConfig, awb: string): Promise<void> {
  const { parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.cancelAwb, {
    UserID: config.userId,
    Password: config.password,
    AWBNo: awb.trim(),
  });
  const bag = responseBag(parsed);
  const message = errorList(bag) || String(bag.Message || "");
  if (/already/i.test(message) && /cancel/i.test(message)) return;
  const statusCode = String(bag.StatusCode ?? bag.ErrorCode ?? "");
  if (statusCode === "0" || /success/i.test(String(bag.Status || message))) return;
  if (/data not found/i.test(message)) {
    throw new Error(`World First has no AWB ${awb} to cancel.`);
  }
  if (message && !isSuccess(bag)) {
    throw new Error(message);
  }
}

export interface WorldFirstPrintResult {
  awb: string;
  forwardingNo: string | null;
  pdfBase64: string;
  labelUrl: string;
  invoiceUrl: string | null;
  boxLabelUrl: string | null;
}

function uploadDir(): string {
  const dir = process.env.VERCEL ? path.join("/tmp", "uploads") : path.join(process.cwd(), "uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function awbFileSafe(awb: string): string {
  return awb.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "awb";
}

async function saveWorldFirstPdf(awb: string, base64: string, suffix = ""): Promise<string | null> {
  const cleaned = base64.replace(/^data:application\/pdf;base64,/i, "").trim();
  if (!cleaned) return null;
  const buf = Buffer.from(cleaned, "base64");
  if (buf.length < 20 || buf.subarray(0, 4).toString() !== "%PDF") return null;
  const filename = `wf-${awbFileSafe(awb)}${suffix}.pdf`;
  await fs.promises.writeFile(path.join(uploadDir(), filename), buf);
  return `/objects/${filename}`;
}

export async function printWorldFirstAwb(
  config: WorldFirstConfig,
  awb: string,
): Promise<WorldFirstPrintResult> {
  const { parsed } = await worldFirstPost(config, WORLD_FIRST_API_PATHS.printAwb, {
    UserID: config.userId,
    Password: config.password,
    AWBNo: awb.trim(),
  });
  const bag = responseBag(parsed);
  if (!isSuccess(bag)) {
    throw new Error(errorList(bag) || "World First Print AWB failed.");
  }
  const printedAwb = String(bag.AWBNo || awb).trim() || awb.trim();
  const labelB64 = String(bag.Pdfdownload || bag.Label || "").trim();
  const invoiceB64 = String(bag.Performa || bag.Invoice || "").trim();
  const boxB64 = String(bag.boxlbl || bag.AuxLbl || "").trim();
  const labelUrl = await saveWorldFirstPdf(printedAwb, labelB64);
  if (!labelUrl) {
    throw new Error("World First Print AWB returned no PDF.");
  }
  const invoiceUrl = invoiceB64 && invoiceB64 !== labelB64 ? await saveWorldFirstPdf(printedAwb, invoiceB64, "-invoice") : null;
  const boxLabelUrl = boxB64 && boxB64 !== labelB64 ? await saveWorldFirstPdf(printedAwb, boxB64, "-box") : null;
  return {
    awb: printedAwb,
    forwardingNo: String(bag.ForwardingNo || bag.ForwardingNo1 || "").trim() || null,
    pdfBase64: labelB64,
    labelUrl,
    invoiceUrl,
    boxLabelUrl,
  };
}
