import "dotenv/config";
import { storage } from "../server/storage";
import { getWorldFirstConfigFromEnv } from "../server/integrations/world-first";
import { WORLD_FIRST_API_DEFAULT_BASE_URL, WORLD_FIRST_API_PATHS } from "../shared/world-first";

function mergeCookies(jar: Map<string, string>, res: Response) {
  const setter = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() || [];
  for (const row of setter) {
    const part = row.split(";")[0];
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1));
  }
}

async function main() {
  for (const id of [
    "6458745c-7bbe-45a3-a87b-704cd00de335",
    "7a36c626-abe5-47ed-ace6-cbcd5fbb30da",
  ]) {
    const job = await storage.getLatestBookingJob(id);
    console.log(
      "\njob",
      id,
      JSON.stringify(
        {
          status: job?.status,
          error: job?.error,
          awb: (job as any)?.awb || (job as any)?.bookingReference,
          events: ((job as any)?.events || (job as any)?.eventLog || [])
            .slice?.(-8)
            ?.map((e: any) => ({
              step: e.step || e.type,
              message: e.message || e.detail,
              at: e.at || e.createdAt,
            })),
        },
        null,
        2,
      ),
    );
  }

  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  async function pf(path: string, init: RequestInit = {}) {
    const res = await fetch(base + path, {
      redirect: "manual",
      ...init,
      headers: {
        Accept: init.headers && (init.headers as any).Accept ? (init.headers as any).Accept : "text/html",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: base + "/",
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { status: res.status, text: await res.text(), location: res.headers.get("location") };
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
      return m ? m[1] : "(missing)";
    };
    // also try select selected option
    const getSelect = (id: string) => {
      const block = page.text.match(new RegExp(`<select[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</select>`, "i"));
      if (!block) return "(missing)";
      const sel = block[1].match(/<option[^>]*selected[^>]*>([^<]*)</i) ||
        block[1].match(/<option[^>]*selected[^>]*value=["']([^"']*)["']/i);
      return sel ? sel[1].trim() : "(none)";
    };
    console.log("\nportal", awb);
    for (const id of [
      "consignee",
      "consigName",
      "txtConsignee",
      "consigadd1",
      "consigadd2",
      "consigadd3",
      "consigadd4",
      "consigpin",
      "consigmobile",
      "consigtel",
      "consigphone",
      "txtservName",
      "txtVendor",
      "hdnPcode",
      "txtProduct",
      "CustRefNo",
      "txtCustRef",
      "ShipmentValue",
      "txtShipmentValue",
      "ForwardingNo",
      "ForwardingNo1",
      "txtForwarding",
    ]) {
      const v = get(id);
      if (v !== "(missing)") console.log(id, v);
      else {
        const s = getSelect(id);
        if (s !== "(missing)") console.log(id, "select", s);
      }
    }
    // search raw for phone patterns near consignee
    const phones = [...page.text.matchAll(/925[\s\-]?980[\s\-]?4715/g)];
    console.log("phone mentions", phones.length);
    const fwd = [...page.text.matchAll(/Forwarding[^<]{0,40}/gi)].slice(0, 5).map((m) => m[0]);
    console.log("Forwarding snippets", fwd);
    const apiErr = [...page.text.matchAll(/APIError[^<]{0,80}/gi)].slice(0, 3).map((m) => m[0]);
    console.log("APIError snippets", apiErr);
  }

  // Tracking API for both
  for (const awb of ["TS4246655", "TS4244185"]) {
    const res = await fetch(`${base}${WORLD_FIRST_API_PATHS.tracking}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ UserID: cfg.userId, Password: cfg.password, AWBNo: awb, Type: "A" }),
    });
    const json = await res.json();
    const head = json?.Response?.Tracking?.[0] || json?.Tracking?.[0] || json;
    console.log(
      "\ntrack",
      awb,
      JSON.stringify(
        {
          VendorName: head?.VendorName,
          ServiceName: head?.ServiceName,
          VendorAWBNo1: head?.VendorAWBNo1,
          VendorAWBNo2: head?.VendorAWBNo2,
          ForwardingNo: head?.ForwardingNo,
          Consignee: head?.Consignee,
          Destination: head?.Destination,
          Status: head?.CurrentStatus || head?.Status,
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
