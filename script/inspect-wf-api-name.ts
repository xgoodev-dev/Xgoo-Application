import "dotenv/config";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL } from "../shared/world-first";

function mergeCookies(jar: Map<string, string>, res: Response) {
  const setter = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() || [];
  for (const row of setter) {
    const part = row.split(";")[0];
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1));
  }
}

async function main() {
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  async function pf(path: string, init: RequestInit = {}) {
    const res = await fetch(base + path, {
      redirect: "manual",
      ...init,
      headers: {
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: base + "/",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { text: await res.text() };
  }
  const home = await pf("/");
  const fields: Record<string, string> = {};
  for (const match of home.text.matchAll(/<input[^>]*>/gi)) {
    const tag = match[0];
    const name = (tag.match(/name=["']([^"']+)["']/i) || [])[1];
    if (!name) continue;
    fields[name] = (tag.match(/value=["']([^"']*)["']/i) || [])[1] || "";
  }
  fields.UserName = cfg.userId;
  fields.Password = cfg.password;
  await pf("/Login/LoginValidate", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
  await pf("/Dashboard/Dashboard");

  for (const awb of ["TS4246655", "TS4244185"]) {
    const page = await pf(
      `/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`,
    );
    const get = (id: string) => {
      const re1 = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
      const m = page.text.match(re1) || page.text.match(re2);
      return m ? m[1] : null;
    };
    console.log("\n", awb);
    for (const id of [
      "hdnapi_name",
      "hdnConsigdestCode",
      "Vendorcode",
      "txtVendor",
      "txtVendor2Code",
      "txtservName",
      "txtservName2",
      "hdnservice",
      "hdnPcode",
      "txtProduct",
      "termsinvoice",
      "csbtypes",
      "txtShipment_Value",
      "txtActualWt",
      "txtWeight",
      "txtPcs",
      "Vol_WeightL",
      "Vol_WeightW",
      "Vol_WeightH",
      "txtContent",
      "ContentDesc",
      "txtgoods",
      "ExportReason",
      "txtexportreason",
      "PurposeofShipment",
    ]) {
      const v = get(id);
      if (v != null) console.log(id, JSON.stringify(v));
    }
    // weight / dim inputs
    const dims = [...page.text.matchAll(/id=["']([^"']*(?:[Ww]eight|[Ll]ength|[Ww]idth|[Hh]eight|Pcs|Content)[^"']*)["'][^>]*value=["']([^"']*)["']/g)]
      .slice(0, 40)
      .map((m) => `${m[1]}=${m[2]}`);
    console.log("dim-ish", dims);
  }

  // Try address validation endpoint like portal
  const val = await fetch(`${base}/Service3/GetAddressValidation`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json;charset=utf-8",
      Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
      Origin: base,
      Referer: `${base}/ShipEntry/CustomerShipEntry`,
    },
    body: JSON.stringify({ pincode: "94582", city: "SAN RAMON", state: "CA" }),
  });
  console.log("\naddress validation", val.status, await val.text());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
