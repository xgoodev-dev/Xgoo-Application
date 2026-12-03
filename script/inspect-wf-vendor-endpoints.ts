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
        Accept: "application/json,text/html",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: base + "/",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    const text = await res.text();
    return { status: res.status, text, loc: res.headers.get("location") };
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

  const awb = "TS4246671";
  const candidates: Array<{ path: string; init?: RequestInit }> = [
    {
      path: "/api/v1/Awbentry/EditAWB",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          UserID: cfg.userId,
          Password: cfg.password,
          CustomerCode: cfg.userId,
          AWBNo: awb,
          RequiredLable: "y",
        }),
      },
    },
    {
      path: "/ShipEntry/ViewVendorRateAPI",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ AWBNo: awb }),
      },
    },
    {
      path: `/ShipEntry/VerifyAddressAPI`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pincode: "94582",
          city: "SAN RAMON",
          state: "CA",
          AWBNo: awb,
        }),
      },
    },
    {
      path: "/api/v1/VendorHelpServiceAPI/VendorDetails",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          UserID: cfg.userId,
          Password: cfg.password,
          AWBNo: awb,
          VendorName: "UPS",
        }),
      },
    },
    {
      path: "/api/v1/Awbentry/printawb",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          UserID: cfg.userId,
          Password: cfg.password,
          CustomerCode: cfg.userId,
          AWBNo: awb,
          Type: "API",
        }),
      },
    },
  ];

  for (const c of candidates) {
    const res = await pf(c.path, c.init);
    console.log("\n", c.path, res.status, res.loc);
    console.log(res.text.replace(/\s+/g, " ").slice(0, 500));
  }

  // Search help for vendor-related APIs
  const help = await pf("/Help");
  const links = [...help.text.matchAll(/href=["']([^"']*Api[^"']*)["']/gi)].map((m) => m[1]);
  const vendorLinks = [...new Set(links.filter((l) => /Vendor|Awb|Forward|Label|UPS|Ship/i.test(l)))];
  console.log("\nhelp links", vendorLinks.slice(0, 40));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
