import "dotenv/config";
import { getWorldFirstConfigFromEnv, buildWorldFirstAwbBody } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL, WORLD_FIRST_API_PATHS } from "../shared/world-first";
import { storage } from "../server/storage";

function hiddenFields(html: string) {
  const out: Record<string, string> = {};
  for (const match of html.matchAll(/<input[^>]*>/gi)) {
    const tag = match[0];
    const name = (tag.match(/name=["']([^"']+)["']/i) || [])[1];
    if (!name) continue;
    out[name] = (tag.match(/value=["']([^"']*)["']/i) || [])[1] || "";
  }
  for (const match of html.matchAll(/<select[^>]*name=["']([^"']+)["'][^>]*>[\s\S]*?<\/select>/gi)) {
    const name = match[1];
    const selected = match[0].match(/<option[^>]*selected[^>]*value=["']([^"']*)["']/i)
      || match[0].match(/<option[^>]*value=["']([^"']*)["'][^>]*selected/i);
    if (selected) out[name] = selected[1];
  }
  return out;
}

function mergeCookies(jar: Map<string, string>, res: Response) {
  const setter = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() || [];
  for (const row of setter) {
    const part = row.split(";")[0];
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1));
  }
}

async function portalFetch(base: string, jar: Map<string, string>, path: string, init: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    redirect: "manual",
    method: init.method || "GET",
    body: init.body,
    headers: {
      Accept: init.accept || "text/html",
      Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
      Origin: base,
      Referer: base + "/",
      ...(init.body ? { "Content-Type": init.contentType || "application/x-www-form-urlencoded" } : {}),
    },
  });
  mergeCookies(jar, res);
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, text: buffer.toString("utf8"), buffer };
}

const KEYS = [
  "AWBNo",
  "txtProduct",
  "Product",
  "ProductCode",
  "Vendor",
  "VendorCode",
  "txtVendor",
  "Service",
  "ServiceName",
  "txtService",
  "VendorAwbNo1",
  "VendorAwbNo2",
  "ForwardingNo",
  "ForwardingNo1",
  "DocumentType",
  "DocumentNumber",
  "CSBType",
  "Dox_Spx",
  "Origin",
  "Destination",
  "OriginName",
  "DestinationName",
  "ShipperPin",
  "ConsigneePin",
  "ShipmentValue",
  "Weight",
  "Pieces",
  "Content",
  "ExportReason",
  "TermofInvoice",
  "InvoiceNo",
  "LSPType",
  "CompanyCode",
  "CustomerRefNo",
  "IEC",
  "txtIEC",
];

async function dumpAwb(base: string, jar: Map<string, string>, awb: string) {
  const page = await portalFetch(base, jar, `/ShipEntry/Edit_shipEntry?AWBNo=${awb}&Type=CustomerShipEntry`);
  const fields = hiddenFields(page.text);
  const picked: Record<string, string> = {};
  for (const key of KEYS) {
    if (fields[key] != null && fields[key] !== "") picked[key] = fields[key];
  }
  // also scan id= patterns for product/vendor/service display inputs
  for (const id of [
    "txtProduct",
    "txtVendor",
    "txtService",
    "VendorAwbNo1",
    "VendorAwbNo2",
    "txtOrigin",
    "txtDestination",
    "ddlDocumentType",
    "txtDocumentNo",
    "ddlCSBType",
    "txtContent",
    "txtShipmentValue",
    "txtWeight",
    "txtPcs",
    "txtExportReason",
    "ddlTermofInvoice",
  ]) {
    const re = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
    const m = page.text.match(re) || page.text.match(re2);
    if (m) picked[`#${id}`] = m[1];
  }
  const icons = [...page.text.matchAll(/PrintAwb(?:Data)?\('([^']+)','[^']+'\)[^>]*>.*?&nbsp;([^<]+)/gi)].map(
    (m) => `${m[1]}:${m[2].trim()}`,
  );
  return { picked, icons, fieldCount: Object.keys(fields).length };
}

async function main() {
  const cfg = getWorldFirstConfigFromEnv();
  if (!cfg) throw new Error("no cfg");
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  const home = await portalFetch(base, jar, "/");
  const loginFields = hiddenFields(home.text);
  loginFields.UserName = cfg.userId;
  loginFields.Password = cfg.password;
  await portalFetch(base, jar, "/Login/LoginValidate", {
    method: "POST",
    body: new URLSearchParams(loginFields).toString(),
    contentType: "application/x-www-form-urlencoded",
  });
  await portalFetch(base, jar, "/Dashboard/Dashboard");

  for (const awb of ["TS4246545", "TS4244185"]) {
    const dump = await dumpAwb(base, jar, awb);
    console.log(`\n===== ${awb} =====`);
    console.log("icons", dump.icons);
    console.log(JSON.stringify(dump.picked, null, 2));
  }

  const shipment = await storage.getShipment("9acc199c-1f2d-428c-871c-6a83bef69d7b");
  if (shipment) {
    const body = buildWorldFirstAwbBody(shipment, cfg);
    const interesting = {
      OriginName: body.OriginName,
      DestinationName: body.DestinationName,
      VendorName: body.VendorName,
      ServiceName: body.ServiceName,
      ProductCode: body.ProductCode,
      Dox_Spx: body.Dox_Spx,
      DocumentType: body.DocumentType,
      DocumentNumber: body.DocumentNumber,
      CSBType: body.CSBType,
      CompanyCode: body.CompanyCode,
      CustomerRefNo: body.CustomerRefNo,
      CustomerCode: body.CustomerCode,
      Weight: body.Weight,
      Pieces: body.Pieces,
      ShipmentValue: body.ShipmentValue,
      Content: body.Content,
      ExportReason: body.ExportReason,
      TermofInvoice: body.TermofInvoice,
      LSPType: body.LSPType,
      RequiredLable: body.RequiredLable,
      RequiredPerforma: body.RequiredPerforma,
      OTP: body.OTP,
      ShipperPin: body.ShipperPin,
      ConsigneePin: body.ConsigneePin,
      ShipperMobile: body.ShipperMobile,
      ConsigneeMobile: body.ConsigneeMobile,
      Performa: body.Performa,
      Dimensions: body.Dimensions,
    };
    console.log("\n===== our rebuild payload for TS4246545 =====");
    console.log(JSON.stringify(interesting, null, 2));
  }

  // Try help page / sample if reachable on WF host
  for (const path of ["/Help", "/Help/Api/POST-api-v1-Awbentry-Awbentry", "/swagger", "/api/v1/Awbentry"]) {
    const res = await portalFetch(base, jar, path, { accept: "text/html,application/json" });
    console.log("path", path, res.status, res.buffer.length, res.text.slice(0, 120).replace(/\s+/g, " "));
  }

  // Print create response keys from a dry look at recent print
  const print = await fetch(`${base}${WORLD_FIRST_API_PATHS.printAwb}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ UserID: cfg.userId, Password: cfg.password, AWBNo: "TS4246545" }),
  });
  const parsed = await print.json();
  console.log("\nprint keys", Object.keys((parsed as any).Response || {}));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
