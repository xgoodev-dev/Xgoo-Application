import "dotenv/config";
import { storage } from "../server/storage";
import {
  buildWorldFirstAwbBody,
  getWorldFirstConfigFromEnv,
} from "../server/integrations/world-first";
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
  const shipmentId = "6458745c-7bbe-45a3-a87b-704cd00de335";
  const s = await storage.getShipment(shipmentId);
  const cfg = getWorldFirstConfigFromEnv();
  if (!s || !cfg) throw new Error("missing shipment/config");
  const body = buildWorldFirstAwbBody(s, cfg);
  console.log(
    "payload",
    JSON.stringify(
      {
        awb: s.awbNumber,
        partnerAwb: (s as any).partnerAwbNumber,
        receiverState: s.receiverState,
        ConsigneeState: body.ConsigneeState,
        BuyerState: (body.Buyerdetails as any)?.State,
        CustomerRefNo: body.CustomerRefNo,
        ShipmentValue: body.ShipmentValue,
        VendorName: body.VendorName,
        ServiceName: body.ServiceName,
        ProductCode: body.ProductCode,
        Dox_Spx: body.Dox_Spx,
        upsSpecialKeys: body.upsSpecial ? Object.keys(body.upsSpecial as object) : [],
        ConsigneeCity: body.ConsigneeCity,
        ConsigneePin: body.ConsigneePin,
        ConsigneeAdd1: body.ConsigneeAdd1,
        DestinationName: body.DestinationName,
        Content: body.Content,
      },
      null,
      2,
    ),
  );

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

  for (const awb of ["TS4246655", "TS4244185", "TS4246645"]) {
    const page = await pf(
      `/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`,
    );
    const get = (id: string) => {
      const re1 = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
      const m = page.text.match(re1) || page.text.match(re2);
      return m ? m[1] : "(missing)";
    };
    console.log("\n", awb, "len", page.text.length);
    for (const id of [
      "consigadd1",
      "consigadd2",
      "consigadd3",
      "consigadd4",
      "consigpin",
      "txtVendor",
      "VendorAwbNo1",
      "VendorAwbNo2",
      "shipadd4",
      "txtContent",
      "Content",
    ]) {
      console.log(id, get(id));
    }
    console.log("has API icon", page.text.includes("PrintAwbData('API'"));
    console.log("Vendor AWB idx", page.text.indexOf("Vendor AWB"));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
