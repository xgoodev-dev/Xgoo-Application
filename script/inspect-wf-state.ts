import "dotenv/config";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL } from "../shared/world-first";

function hiddenFields(html: string) {
  const out: Record<string, string> = {};
  for (const match of html.matchAll(/<input[^>]*>/gi)) {
    const tag = match[0];
    const name = (tag.match(/name=["']([^"']+)["']/i) || [])[1];
    const id = (tag.match(/id=["']([^"']+)["']/i) || [])[1];
    const val = (tag.match(/value=["']([^"']*)["']/i) || [])[1] || "";
    if (name) out[`n:${name}`] = val;
    if (id) out[`i:${id}`] = val;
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

async function main() {
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  async function pf(path: string, init: RequestInit = {}) {
    const res = await fetch(base + path, {
      redirect: "manual",
      ...init,
      headers: {
        Accept: "text/html",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { text: await res.text(), status: res.status };
  }
  const home = await pf("/");
  const fields = hiddenFields(home.text);
  const login: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k.startsWith("n:")) login[k.slice(2)] = v;
  }
  login.UserName = cfg.userId;
  login.Password = cfg.password;
  await pf("/Login/LoginValidate", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(login).toString(),
  });
  await pf("/Dashboard/Dashboard");

  for (const awb of ["TS4246645", "TS4244185", "TS4246545"]) {
    const page = await pf(`/ShipEntry/Edit_shipEntry?AWBNo=${awb}&Type=CustomerShipEntry`);
    const f = hiddenFields(page.text);
    const pick = [
      "i:consigadd3",
      "i:consigadd4",
      "i:consigpin",
      "i:shipadd3",
      "i:shipadd4",
      "i:shippin",
      "i:txtService",
      "i:txtVendor",
      "i:txtProduct",
      "i:VendorAwbNo1",
      "i:VendorAwbNo2",
      "n:ConsigneeState",
      "n:ConsigneeCity",
      "n:ShipperState",
      "n:ShipperCity",
    ];
    const out: Record<string, string> = {};
    for (const k of pick) if (f[k]) out[k] = f[k];
    // broader state/city
    for (const [k, v] of Object.entries(f)) {
      if (/state|city|pin|service|vendorawb|consig|shipadd/i.test(k) && v) out[k] = v;
    }
    const icons = [...page.text.matchAll(/PrintAwb(?:Data)?\('([^']+)'/gi)].map((m) => m[1]);
    console.log("\n", awb, "icons", [...new Set(icons)]);
    console.log(JSON.stringify(out, null, 2));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
