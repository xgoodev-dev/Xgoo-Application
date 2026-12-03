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

  for (const path of [
    "/ShipEntry/CustomerShipEntry",
    "/Scripts/CustomJS/Validate.js",
    "/Scripts/CustomJS/AjaxGetPost.js",
    "/Scripts/CustomJS/AjaxGetPost.js?v=1.0.15",
  ]) {
    const page = await pf(path);
    const count = (page.text.match(/UPSAddressValidation/g) || []).length;
    console.log(path, "len", page.text.length, "UPS hits", count);
    if (count > 0 && /function\s+UPSAddressValidation|UPSAddressValidation\s*=/.test(page.text)) {
      const idx = page.text.search(/function\s+UPSAddressValidation|UPSAddressValidation\s*=/);
      console.log(page.text.slice(idx, idx + 2000));
      fs.writeFileSync("tmp-wf-ups-def.js", page.text.slice(idx, idx + 5000));
    }
  }

  // Also search layout scripts referenced on edit page
  const edit = await pf("/ShipEntry/Edit_shipEntry?AWBNo=TS4244185&Type=CustomerShipEntry");
  const inline = [...edit.text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .filter((t) => /UPSAddressValidation/.test(t));
  console.log("inline scripts with UPS", inline.length);
  for (const t of inline.slice(0, 2)) {
    const idx = t.search(/UPSAddressValidation/);
    console.log(t.slice(Math.max(0, idx - 100), idx + 1500));
  }
  const srcs = [...edit.text.matchAll(/src=["']([^"']+)["']/g)].map((m) => m[1]);
  for (const src of srcs) {
    if (!/\.js/i.test(src)) continue;
    const url = src.startsWith("http") ? src : base + (src.startsWith("/") ? src : `/${src}`);
    try {
      const res = await fetch(url, {
        headers: { Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ") },
      });
      const text = await res.text();
      if (/function\s+UPSAddressValidation|UPSAddressValidation\s*=/.test(text)) {
        console.log("DEF IN", src);
        const idx = text.search(/function\s+UPSAddressValidation|UPSAddressValidation\s*=/);
        console.log(text.slice(idx, idx + 2500));
        fs.writeFileSync("tmp-wf-ups-def.js", text.slice(idx, idx + 8000));
      }
    } catch {
      /* ignore */
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
