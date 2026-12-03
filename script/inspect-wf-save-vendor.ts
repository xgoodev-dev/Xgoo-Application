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
  const page = await pf("/ShipEntry/CustomerShipEntry");
  fs.writeFileSync("tmp-wf-customer-shipentry.html", page.text);

  const needles = [
    "UPSAUTH",
    "VENDORAPI",
    "VendorApi",
    "ForwardingNo",
    "GenerateLabel",
    "SaveShip",
    "btnSave",
    "InsertData",
    "SaveData",
    "EditAWB",
    "RequiredLable",
    "api_name",
  ];
  for (const n of needles) {
    const count = (page.text.match(new RegExp(n, "g")) || []).length;
    console.log(n, count);
  }

  // Extract save-related ajax urls
  const urls = [...page.text.matchAll(/url\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
  const saveUrls = [...new Set(urls.filter((u) => /Save|Insert|Update|Ship|Awb|Vendor|UPS/i.test(u)))];
  console.log("ajax urls", saveUrls);

  // Help EditAWB
  for (const path of [
    "/Help/Api/POST-api-v1-Awbentry-EditAWB",
    "/Help/Api/POST-api-v1-Awbentry-Awbentry",
  ]) {
    const help = await pf(path);
    console.log("\n", path, help.text.length);
    const pre = help.text.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
    if (pre) console.log(pre[1].replace(/<[^>]+>/g, "").slice(0, 2500));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
