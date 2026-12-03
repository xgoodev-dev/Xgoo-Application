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
    const text = await res.text();
    return { status: res.status, location: res.headers.get("location"), text };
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

  for (const body of ["{}", ""]) {
    const res = await portalFetch("/APIDoc/GetData", {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body,
    });
    console.log("GetData body=", JSON.stringify(body), "status", res.status, "loc", res.location, "len", res.text.length);
    console.log(res.text.slice(0, 300));
    if (res.status === 200 && res.text.includes("CreateshipmentRequest")) {
      fs.writeFileSync("tmp-wf-apidata-raw.json", res.text);
      const parsed = JSON.parse(res.text);
      const file = typeof parsed.file === "string" ? JSON.parse(parsed.file) : parsed.file;
      fs.writeFileSync("tmp-wf-apidata.json", JSON.stringify(file, null, 2));
      console.log("keys", Object.keys(file || {}));
      console.log("CreateshipmentRequest keys", Object.keys(file.CreateshipmentRequest || {}));
      console.log(JSON.stringify(file.CreateshipmentRequest, null, 2).slice(0, 4000));
      console.log("\n--- response ---");
      console.log(JSON.stringify(file.CreateshipmentResponse, null, 2).slice(0, 2000));
      break;
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
