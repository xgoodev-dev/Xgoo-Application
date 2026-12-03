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
        Accept: "text/html,application/json",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: base + "/",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { status: res.status, text: await res.text(), loc: res.headers.get("location") };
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
    "/Notification/Notification?VendorApiData",
    "/Notification/VendorApiData",
    "/Notification/GetVendorApiData",
    "/ShipEntry/GetVendorApiError?AWBNo=TS4246655",
  ]) {
    const res = await pf(path);
    console.log("\n", path, res.status, res.loc, "len", res.text.length);
    const snippet = res.text.replace(/\s+/g, " ").slice(0, 500);
    console.log(snippet);
    if (res.text.includes("TS4246655") || res.text.includes("TS4244185")) {
      for (const awb of ["TS4246655", "TS4244185", "TS4246645"]) {
        const i = res.text.indexOf(awb);
        if (i >= 0) console.log("ctx", awb, res.text.slice(Math.max(0, i - 120), i + 200).replace(/\s+/g, " "));
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
