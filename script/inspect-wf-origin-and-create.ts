import "dotenv/config";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL, WORLD_FIRST_API_PATHS } from "../shared/world-first";
import { findWorldFirstMaster, WORLD_FIRST_STATIONS } from "../shared/world-first-masters";

function mergeCookies(jar: Map<string, string>, res: Response) {
  const setter = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() || [];
  for (const row of setter) {
    const part = row.split(";")[0];
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1));
  }
}

async function main() {
  console.log("VTZ?", findWorldFirstMaster(WORLD_FIRST_STATIONS, "VISAKHAPATNAM"));
  console.log("HYD", findWorldFirstMaster(WORLD_FIRST_STATIONS, "HYD"));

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

  for (const awb of ["TS4246655", "TS4244185"]) {
    const page = await pf(
      `/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`,
    );
    const get = (id: string) => {
      const re1 = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
      const m = page.text.match(re1) || page.text.match(re2);
      return m ? m[1] : null;
    };
    console.log("\n", awb);
    for (const id of [
      "shiporigincode",
      "shiporigin",
      "OriginCode",
      "hdnOrigin",
      "txtOrigin",
      "originname",
      "txtOriginName",
      "BranchCode",
      "branchcode",
      "hdnbranch",
      "CompanyCode",
      "hdnCompany",
      "txtCompany",
      "LSPType",
      "hdnmodeId",
      "Dox_Spx",
      "hdnPcode",
      "CSB4",
      "CSB5",
      "rdbCSB4",
      "rdbCSB5",
      "ExportReason",
      "txtexport",
      "txtExportReason",
      "Purpose",
    ]) {
      const v = get(id);
      if (v != null) console.log(id, v);
    }
    const originHits = [...page.text.matchAll(/id=["']([^"']*[Oo]rigin[^"']*)["'][^>]*value=["']([^"']*)["']/g)]
      .slice(0, 20)
      .map((m) => `${m[1]}=${m[2]}`);
    console.log("origin-ish", originHits);
  }

  // printawb for both to see APIStatus/APIError/ForwardingNo
  for (const awb of ["TS4246655", "TS4244185"]) {
    const res = await fetch(`${base}${WORLD_FIRST_API_PATHS.printAwb}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        UserID: cfg.userId,
        Password: cfg.password,
        CustomerCode: cfg.userId,
        AWBNo: awb,
      }),
    });
    const json = await res.json();
    const bag = json.Response || json;
    console.log(
      "\nprintawb",
      awb,
      JSON.stringify(
        {
          Status: bag.Status,
          ResponseCode: bag.ResponseCode,
          APIStatus: bag.APIStatus,
          APIError: bag.APIError,
          AWBNo: bag.AWBNo,
          ForwardingNo: bag.ForwardingNo,
          ForwardingNo1: bag.ForwardingNo1,
          hasPdf: Boolean(bag.Pdfdownload || bag.Label),
          Error: bag.Error || bag.ErrorDisc,
        },
        null,
        2,
      ),
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
