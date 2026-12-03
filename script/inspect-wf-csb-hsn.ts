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
    const getSelect = (id: string) => {
      const block = page.text.match(
        new RegExp(`<select[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</select>`, "i"),
      );
      if (!block) return null;
      const selected =
        block[1].match(/<option[^>]*selected[^>]*value=["']([^"']*)["'][^>]*>/i) ||
        block[1].match(/<option[^>]*value=["']([^"']*)["'][^>]*selected[^>]*>/i) ||
        block[1].match(/<option[^>]*selected[^>]*>([^<]*)</i);
      return selected ? selected[1].trim() : null;
    };
    console.log("\n", awb);
    for (const id of [
      "csbtypes",
      "ddlDN",
      "txtCurr",
      "txtpayTerm",
      "Buisness_Type",
      "Firm",
      "NFEI",
      "Format",
      "txtContent",
      "txtgoodsdesc",
      "goodsdesc",
      "txtDesc",
      "ExportReason",
      "txtexportreason",
      "Purpose",
      "txtPurpose",
      "InvoiceNo",
      "txtInvoiceNo",
      "txtInvNo",
    ]) {
      const v = get(id) ?? getSelect(id);
      if (v != null) console.log(id, JSON.stringify(v));
    }
    // performa table snippet
    const perf = page.text.match(/id=["']tblperforma["'][\s\S]{0,5000}/i);
    if (perf) {
      const cells = [...perf[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
        .map((m) => m[1].replace(/<[^>]+>/g, "").trim())
        .filter(Boolean)
        .slice(0, 40);
      console.log("performa cells", cells);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
