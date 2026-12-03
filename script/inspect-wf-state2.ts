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
        Accept: init.headers && (init.headers as any).Accept ? (init.headers as any).Accept : "text/html",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: base + "/",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    const text = await res.text();
    return { status: res.status, text, location: res.headers.get("location") };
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
  const login = await pf("/Login/LoginValidate", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" },
    body: new URLSearchParams(fields).toString(),
  });
  console.log("login", login.status, login.location);
  await pf("/Dashboard/Dashboard");

  for (const awb of ["TS4246645", "TS4244185"]) {
    const page = await pf(`/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`);
    console.log("\n", awb, "status", page.status, "len", page.text.length);
    for (const id of [
      "consigadd3",
      "consigadd4",
      "consigpin",
      "consigneestatecode",
      "shipadd3",
      "shipadd4",
      "shippin",
      "txtService",
      "txtVendor",
      "VendorAwbNo1",
      "VendorAwbNo2",
      "txtShipmentValue",
      "ShipmentValue",
    ]) {
      const re1 = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
      const m = page.text.match(re1) || page.text.match(re2);
      console.log(id, m ? m[1] : "(missing)");
    }
    const vendorIdx = page.text.indexOf("Vendor AWB");
    console.log("Vendor AWB text idx", vendorIdx);
    const apiIcon = page.text.includes("PrintAwbData('API'");
    console.log("has API icon", apiIcon);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
