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
  await portalFetch("/APIDoc/APIDoc", { headers: { Accept: "text/html" } });

  const table = await portalFetch("/APIDoc/GetTable", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ custcode: cfg.userId }),
  });
  const parsed = JSON.parse(table.text) as Array<Array<Record<string, string>>>;
  console.log("table count", parsed.length);
  for (let i = 0; i < parsed.length; i++) {
    const rows = parsed[i] || [];
    const headers = Object.keys(rows[0] || {});
    console.log(`\n#${i} rows=${rows.length} headers=${headers.join(",")}`);
    const sample = rows.slice(0, 3);
    console.log(JSON.stringify(sample, null, 2).slice(0, 500));
    const ups = rows.filter((r) => /UPS|WORLDWIDE/i.test(JSON.stringify(r))).slice(0, 15);
    if (ups.length) {
      console.log("UPS-ish", JSON.stringify(ups, null, 2));
    }
  }

  // remaining validation fields after CODAmount
  const main = parsed[0] || [];
  const rest = main.filter((row) =>
    /CompanyCode|CSB|Invoice|OTP|LSP|Required|KYC|Export|Vendor|Product|Service|Ref/i.test(row.Element || ""),
  );
  console.log("\nmain remaining", JSON.stringify(rest, null, 2));
  fs.writeFileSync("tmp-wf-apitable-full.json", JSON.stringify(parsed, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
