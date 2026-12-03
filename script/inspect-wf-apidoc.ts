import "dotenv/config";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL } from "../shared/world-first";
import fs from "fs";

function hiddenFields(html: string) {
  const out: Record<string, string> = {};
  for (const match of html.matchAll(/<input[^>]*>/gi)) {
    const tag = match[0];
    const name = (tag.match(/name=["']([^"']+)["']/i) || [])[1];
    if (!name) continue;
    out[name] = (tag.match(/value=["']([^"']*)["']/i) || [])[1] || "";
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
      Accept: init.accept || "text/html,application/json,*/*",
      Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
      Origin: base,
      Referer: base + "/",
      ...(init.body ? { "Content-Type": init.contentType || "application/x-www-form-urlencoded" } : {}),
    },
  });
  mergeCookies(jar, res);
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, location: res.headers.get("location"), text: buffer.toString("utf8"), buffer };
}

async function main() {
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  const home = await portalFetch(base, jar, "/");
  const fields = hiddenFields(home.text);
  fields.UserName = cfg.userId;
  fields.Password = cfg.password;
  await portalFetch(base, jar, "/Login/LoginValidate", {
    method: "POST",
    body: new URLSearchParams(fields).toString(),
    contentType: "application/x-www-form-urlencoded",
  });
  await portalFetch(base, jar, "/Dashboard/Dashboard");

  for (const path of [
    "/APIDoc/APIDoc",
    "/APIDoc",
    "/Help",
    "/Help/Api/POST-api-v1-Awbentry-Awbentry",
    "/Scripts/CustomJS/ShipEntry.js",
    "/Scripts/ShipEntry/ShipEntry.js",
    "/Content/CustomJS/ShipEntry.js",
  ]) {
    const res = await portalFetch(base, jar, path);
    console.log(path, res.status, res.location, res.buffer.length, res.text.slice(0, 200).replace(/\s+/g, " "));
    if (res.status === 200 && res.buffer.length > 1000) {
      fs.writeFileSync(`tmp-wf-${path.replace(/\W+/g, "_")}.html`, res.text);
    }
  }

  // scrape select values + service from both AWBs more carefully
  for (const awb of ["TS4246545", "TS4244185"]) {
    const page = await portalFetch(base, jar, `/ShipEntry/Edit_shipEntry?AWBNo=${awb}&Type=CustomerShipEntry`);
    const extract = (id: string) => {
      const patterns = [
        new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i"),
        new RegExp(`name=["']${id}["'][^>]*value=["']([^"']*)["']`, "i"),
        new RegExp(`value=["']([^"']*)["'][^>]*(?:id|name)=["']${id}["']`, "i"),
      ];
      for (const re of patterns) {
        const m = page.text.match(re);
        if (m) return m[1];
      }
      // select selected option
      const block = page.text.match(new RegExp(`<(?:select)[^>]*(?:id|name)=["']${id}["'][^>]*>([\\s\\S]*?)</select>`, "i"));
      if (block) {
        const sel = block[1].match(/<option[^>]*selected[^>]*value=["']([^"']*)["']/i)
          || block[1].match(/<option[^>]*value=["']([^"']*)["'][^>]*selected/i)
          || block[1].match(/<option[^>]*selected[^>]*>([^<]*)</i);
        if (sel) return sel[1].trim();
      }
      return "";
    };
    const ids = [
      "txtProduct",
      "txtVendor",
      "txtService",
      "ProductCode",
      "VendorCode",
      "ServiceCode",
      "VendorAwbNo1",
      "VendorAwbNo2",
      "txtShipmentValue",
      "ShipmentValue",
      "txtWeight",
      "txtPcs",
      "txtContent",
      "ddlCSB",
      "CSBType",
      "DocumentType",
      "DocumentNumber",
      "txtDocumentNo",
      "ddlDocumentType",
      "OriginName",
      "DestinationName",
      "txtOrigin",
      "txtDestination",
      "CompanyCode",
      "CustomerRefNo",
      "Dox_Spx",
      "ddlDoxSpx",
    ];
    const picked: Record<string, string> = {};
    for (const id of ids) {
      const v = extract(id);
      if (v) picked[id] = v;
    }
    // find service near label
    const svc = page.text.match(/Service[\s\S]{0,80}?value=["']([^"']+)["']/i);
    const val = page.text.match(/Shipment Value[\s\S]{0,120}?value=["']([^"']+)["']/i);
    const vendorAwb = page.text.match(/VendorAwbNo1["'][^>]*value=["']([^"']*)["']/i);
    console.log("\n", awb, picked);
    console.log("svc hint", svc?.[1], "value hint", val?.[1], "vendorawb", vendorAwb?.[1]);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
