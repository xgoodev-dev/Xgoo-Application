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
        Accept: "application/json,text/html",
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

  const res = await pf("/Notification/VendorApiData");
  const json = JSON.parse(res.text);
  const rows = Array.isArray(json.result) ? json.result : [];
  console.log("total vendor logs", rows.length);
  const interesting = rows.filter((r: any) =>
    /TS4246655|TS4246645|TS4246545|TS4244185|SHIP|CREATE|LABEL|OAUTH|Address/i.test(
      `${r.AWBNo || ""} ${r.FunctionName || ""} ${r.LogDescription || ""}`,
    ),
  );
  console.log(
    "interesting",
    interesting.slice(0, 30).map((r: any) => ({
      date: r.LogDate,
      time: r.LogTime,
      fn: r.FunctionName,
      awb: r.AWBNo,
      desc: String(r.LogDescription || "").slice(0, 300),
    })),
  );

  // Today's create-ish logs
  const today = rows.filter((r: any) => String(r.LogDate || "").includes("02/12/2026") || String(r.LogDate || "").includes("2/12/2026") || String(r.LogDate || "").includes("12/02/2026"));
  console.log(
    "today-ish",
    today.slice(0, 40).map((r: any) => ({
      date: r.LogDate,
      time: r.LogTime,
      fn: r.FunctionName,
      awb: r.AWBNo,
      desc: String(r.LogDescription || "").slice(0, 250),
    })),
  );

  const fns = [...new Set(rows.map((r: any) => r.FunctionName))];
  console.log("function names", fns);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
