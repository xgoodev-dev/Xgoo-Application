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

  for (const awb of ["TS4246671", "TS4246655", "TS4244185"]) {
    const page = await pf(
      `/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`,
    );
    const hasKycTable = /Kyctbl/i.test(page.text);
    const kycRows = (page.text.match(/imagetype/gi) || []).length;
    const apiIcon = page.text.includes("PrintAwbData('API'");
    const vendorIdx = page.text.indexOf("Vendor AWB");
    console.log({
      awb,
      hasKycTable,
      kycRows,
      apiIcon,
      vendorIdx,
      terms: (page.text.match(/id=["']termsinvoice["'][^>]*value=["']([^"']*)["']/i) || [])[1],
      firm: (page.text.match(/id=["']Firm["'][^>]*value=["']([^"']*)["']/i) || [])[1],
      add2: (page.text.match(/id=["']consigadd4["'][^>]*value=["']([^"']*)["']/i) || [])[1],
      state: (page.text.match(/id=["']consigadd4["'][^>]*value=["']([^"']*)["']/i) || [])[1],
      ref: (page.text.match(/id=["']txtRefer["'][^>]*value=["']([^"']*)["']/i) || [])[1],
    });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
