import "dotenv/config";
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

function inputVal(html: string, id: string): string {
  const re1 = new RegExp(`id=["']${id}["'][^>]*value=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`value=["']([^"']*)["'][^>]*id=["']${id}["']`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? m[1] : "";
}

async function main() {
  const awb = process.argv[2] || "TS4246671";
  const cfg = getWorldFirstConfigFromEnv()!;
  const base = (cfg.baseUrl || WORLD_FIRST_API_DEFAULT_BASE_URL).replace(/\/$/, "");
  const jar = new Map<string, string>();
  async function pf(path: string, init: RequestInit = {}) {
    const res = await fetch(base + path, {
      redirect: "manual",
      ...init,
      headers: {
        Accept: "application/json,text/html,*/*",
        Cookie: [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        Origin: base,
        Referer: `${base}/ShipEntry/Edit_shipEntry?AWBNo=${awb}&Type=CustomerShipEntry`,
        ...(init.headers || {}),
      },
    });
    mergeCookies(jar, res);
    return { status: res.status, text: await res.text(), loc: res.headers.get("location") };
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
  const page = await pf(`/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`);

  const shipEntrydata = {
    hdnmodeId: "Update",
    txtAWBNo: awb,
    hdnAwbNo: awb,
    txtProduct: inputVal(page.text, "txtProduct") || "INTL SAMPLE",
    hdnPcode: inputVal(page.text, "hdnPcode") || "SPX",
    txtVendor: inputVal(page.text, "txtVendor") || "UPS",
    Vendorcode: inputVal(page.text, "Vendorcode") || "UPS",
    txtservName: inputVal(page.text, "txtservName") || "WORLDWIDE EXPRESS SAVER",
    ServiceCode: inputVal(page.text, "ServiceCode") || "",
    txtpayTerm: inputVal(page.text, "txtpayTerm") || "R",
    CSB_Type: "CSB4",
    GST_Invoice: "0",
    Firm: "",
    NFEI: true,
    hdnapi_name: "UPSAUTH",
    Final_API_Name: "UPSAUTH",
    txtRefer: inputVal(page.text, "txtRefer") || "WF696",
    txtShipment_Value: inputVal(page.text, "txtShipment_Value") || "2800",
    termsinvoice: "",
    Selfinvoice: true,
    objShipper: {
      shipname: inputVal(page.text, "shipname"),
      shipadd1: inputVal(page.text, "shipadd1"),
      shipadd2: inputVal(page.text, "shipadd2"),
      shipadd3: inputVal(page.text, "shipadd3"),
      shipadd4: "ANDHRA PRADESH",
      shippin: inputVal(page.text, "shippin"),
      shipmobile: inputVal(page.text, "shipmobile"),
      shiporigin: "HYDERABAD",
      shiporigincode: "HYD",
    },
    objConsignee: {
      consigName: inputVal(page.text, "consigName"),
      consigadd1: inputVal(page.text, "consigadd1"),
      consigadd2: inputVal(page.text, "consigadd2"),
      consigadd3: inputVal(page.text, "consigadd3"),
      consigadd4: "CA",
      consigpin: inputVal(page.text, "consigpin"),
      consigmobile: inputVal(page.text, "consigmobile"),
      hdnConsigdestCode: "US",
    },
    objWeights: {
      txtactualWeight: inputVal(page.text, "txtactualWeight") || "22.000",
      txtvolWeight: inputVal(page.text, "txtvolWeight") || "22.000",
      txtchrgWeight: inputVal(page.text, "txtchrgWeight") || "22.000",
    },
    lstPerforma: [],
    lstWeightDetails: [],
    awbChargesList: [],
    vendChargesList: [],
    chkInsuCvrg: false,
    Insurance_value: 0,
    UPSBillShipmentTo: "",
    txtAgent_awbno: "",
    txtAgent_awbno1: "",
  };

  console.log("posting AwbEntrySave for", awb, {
    shipper: shipEntrydata.objShipper.shipname,
    consignee: shipEntrydata.objConsignee.consigName,
    state: shipEntrydata.objConsignee.consigadd4,
    vendor: shipEntrydata.txtVendor,
    api: shipEntrydata.hdnapi_name,
  });

  const save = await pf("/ShipEntry/AwbEntrySave", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ shipEntrydata: JSON.stringify(shipEntrydata) }),
  });
  console.log("save status", save.status);
  console.log(save.text.slice(0, 2000));

  // Check printawb afterwards
  const print = await fetch(`${base}${WORLD_FIRST_API_PATHS.printAwb}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      UserID: cfg.userId,
      Password: cfg.password,
      CustomerCode: cfg.userId,
      AWBNo: awb,
    }),
  });
  const bag = (await print.json()).Response || {};
  console.log("after printawb", {
    ForwardingNo: bag.ForwardingNo,
    APIStatus: bag.APIStatus,
    APIError: bag.APIError,
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
