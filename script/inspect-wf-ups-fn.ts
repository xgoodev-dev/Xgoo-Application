import "dotenv/config";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL } from "../shared/world-first";
import fs from "fs";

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
    return { status: res.status, text: await res.text() };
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
  const entry = await pf("/ShipEntry/CustomerShipEntry");
  const scripts = [...entry.text.matchAll(/src=["']([^"']+)["']/g)]
    .map((m) => m[1])
    .filter((s) => /Ship|Custom|UPS|Vendor|Awb|Common/i.test(s));
  console.log("candidate scripts", scripts);

  for (const src of scripts) {
    const url = src.startsWith("http") ? src : base + (src.startsWith("/") ? src : `/${src}`);
    const res = await fetch(url, {
      headers: { Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ") },
    });
    const text = await res.text();
    if (!/UPSAddressValidation|function\s+UPS/i.test(text)) continue;
    console.log("HIT", src, "len", text.length);
    fs.writeFileSync("tmp-wf-ups-script.js", text);
    const idx = text.indexOf("UPSAddressValidation");
    console.log(text.slice(Math.max(0, idx - 200), idx + 1200));
    const defs = [...text.matchAll(/function\s+(\w*UPS\w*)\s*\(/g)].map((m) => m[1]);
    console.log("UPS funcs", defs);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
