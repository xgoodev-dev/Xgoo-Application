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

async function portalFetch(base: string, jar: Map<string, string>, path: string, init: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    redirect: "manual",
    method: init.method || "GET",
    body: init.body,
    headers: {
      Accept: "*/*",
      Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
      Origin: base,
      Referer: `${base}/APIDoc/APIDoc`,
      ...(init.body ? { "Content-Type": init.contentType || "application/x-www-form-urlencoded" } : {}),
    },
  });
  mergeCookies(jar, res);
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, text: buffer.toString("utf8"), buffer };
}

async function main() {
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  const home = await portalFetch(base, jar, "/");
  const fields = hiddenFields(home.text);
  fields.UserName = cfg.userId;
  fields.Password = cfg.password;
  await portalFetch(base, jar, "/Login/LoginValidate", {
    method: "POST",
    body: new URLSearchParams(fields).toString(),
    contentType: "application/x-www-form-urlencoded",
  });
  await portalFetch(base, jar, "/Dashboard/Dashboard");
  const js = await portalFetch(base, jar, "/Scripts/CustomJS/APIDoc.js?v.1.21");
  console.log("APIDoc.js", js.status, js.buffer.length);
  fs.writeFileSync("tmp-wf-APIDoc.js", js.text);

  // Also try endpoints that return sample JSON
  for (const path of [
    "/APIDoc/GetAPIDoc",
    "/APIDoc/GetAPIDetails",
    "/APIDoc/BindAPI",
    "/APIDoc/GetShipAPI",
    "/APIDoc/GetAPIJson",
  ]) {
    const res = await portalFetch(base, jar, path, {
      method: "POST",
      body: "{}",
      contentType: "application/json; charset=utf-8",
      accept: "application/json",
    } as any);
    console.log(path, res.status, res.text.slice(0, 200).replace(/\s+/g, " "));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
