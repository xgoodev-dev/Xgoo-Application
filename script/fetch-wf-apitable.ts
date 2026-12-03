import "dotenv/config";
import fs from "fs";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL } from "../shared/world-first";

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

async function main() {
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();

  async function portalFetch(path: string, init: RequestInit = {}) {
    const res = await fetch(base + path, {
      redirect: "manual",
      ...init,
      headers: {
        Accept: "application/json, text/javascript, */*; q=0.01",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: `${base}/APIDoc/APIDoc`,
        "X-Requested-With": "XMLHttpRequest",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { status: res.status, text: await res.text() };
  }

  const home = await portalFetch("/", { headers: { Accept: "text/html" } });
  const fields = hiddenFields(home.text);
  fields.UserName = cfg.userId;
  fields.Password = cfg.password;
  await portalFetch("/Login/LoginValidate", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" },
    body: new URLSearchParams(fields).toString(),
  });
  await portalFetch("/Dashboard/Dashboard", { headers: { Accept: "text/html" } });
  const doc = await portalFetch("/APIDoc/APIDoc", { headers: { Accept: "text/html" } });
  const cust =
    (doc.text.match(/id=["']SessionCustCode["'][^>]*value=["']([^"']*)["']/i) || [])[1] ||
    (doc.text.match(/value=["']([^"']*)["'][^>]*id=["']SessionCustCode["']/i) || [])[1] ||
    cfg.userId;
  console.log("custcode", cust);

  const table = await portalFetch("/APIDoc/GetTable", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ custcode: cust }),
  });
  console.log("GetTable", table.status, table.text.slice(0, 200));
  fs.writeFileSync("tmp-wf-apitable.json", table.text);
  try {
    const parsed = JSON.parse(table.text);
    const first = Array.isArray(parsed) ? parsed[0] : null;
    if (Array.isArray(first)) {
      const interesting = first.filter((row: any) =>
        /CustomerRef|CompanyCode|Vendor|Product|Service|CSB|ShipmentValue|Required|OTP|ups|Label|Forward/i.test(
          JSON.stringify(row),
        ),
      );
      console.log("rows", first.length, "interesting", interesting.length);
      console.log(JSON.stringify(interesting.slice(0, 40), null, 2));
    } else {
      console.log("top keys", Object.keys(parsed || {}));
    }
  } catch (e) {
    console.error(e);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
