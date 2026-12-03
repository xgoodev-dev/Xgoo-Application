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

function val(html: string, id: string): string {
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
  const page = (await pf(`/ShipEntry/Edit_shipEntry?AWBNo=${encodeURIComponent(awb)}&Type=CustomerShipEntry`)).text;
  const v = (id: string) => val(page, id);

  const shipEntrydata = {
    hdnmodeId: "Update",
    txtAWBNo: awb,
    hdnAwbNo: awb,
    ViewCheck: "CustomerShipEntry",
    hdnapi_name: v("hdnapi_name") || "UPSAUTH",
    Final_API_Name: v("Final_API_Name") || "UPSAUTH",
    txtKeydate2: v("txtKeydate2") || new Date().toLocaleDateString("en-GB"),
    txtBooktime: v("txtBooktime") || "",
    txtCompanyName: v("txtCompanyName") || "",
    txtCompanyCode: v("txtCompanyCode") || "",
    txtProduct: v("txtProduct") || "INTL SAMPLE",
    hdnPcode: v("hdnPcode") || "SPX",
    txtVendor: v("txtVendor") || "UPS",
    Vendorcode: v("Vendorcode") || "UPS",
    txtservName: v("txtservName") || "WORLDWIDE EXPRESS SAVER",
    ServiceCode: v("ServiceCode") || "",
    txtpayTerm: v("txtpayTerm") || "R",
    CSB_Type: "CSB4",
    GST_Invoice: "0",
    Firm: "",
    NFEI: true,
    Format: "",
    termsinvoice: "",
    Selfinvoice: true,
    txtRefer: v("txtRefer") || "WF696",
    txtShipment_Value: v("txtShipment_Value") || "2800",
    txtCurr: v("txtCurr") || "INR",
    txtContent: v("txtContent") || "ARTIFICIAL JEWELLERY",
    ddlDN: "SPX",
    txtPieces: "1",
    txtactualWeight: v("txtactualWeight") || "22.000",
    txtvolWeight: v("txtvolWeight") || "22.000",
    txtchrgWeight: v("txtchrgWeight") || "22.000",
    txtvendorWeight: v("txtvendorWeight") || "22.000",
    txtAgent_awbno: "",
    txtAgent_awbno1: "",
    chkInsuCvrg: false,
    Insurance_value: 0,
    chkPaperless: true,
    UPSBillShipmentTo: "",
    shiporigincode: v("shiporigincode") || "HYD",
    shiporigin: v("shiporigin") || "HYDERABAD",
    LSPType: "I",
    hdnSaveAsDraft: "FALSE",
    objCustomer: {
      custCode: v("custCode") || cfg.userId,
      custName: v("custName") || cfg.userId,
      custContactperson: v("custContactperson") || "",
      custAdd1: v("custAdd1") || "",
      custAdd2: v("custAdd2") || "",
      custAdd3: v("custAdd3") || "",
      custAdd4: v("custAdd4") || "",
      custPincode: v("custPincode") || "",
      custTelNo: v("custTelNo") || "",
      custFax: "",
      custMobile: v("custMobile") || "",
      custEmail: v("custEmail") || "",
    },
    objShipper: {
      shipcode: v("shipcode") || "",
      shipname: v("shipname"),
      shipperson: v("shipperson") || v("shipname"),
      shipadd1: v("shipadd1"),
      shipadd2: v("shipadd2"),
      shipadd3: v("shipadd3"),
      shipadd4: "ANDHRA PRADESH",
      shippin: v("shippin"),
      shiptel1: v("shiptel1") || v("shipmobile"),
      shipfax: "",
      shipmobile: v("shipmobile"),
      shipmail: v("shipmail") || "",
      shipIECNo: v("shipIECNo") || "",
      shipGSTNo: v("shipGSTNo") || "",
      shiporigin: v("shiporigin") || "HYDERABAD",
      shiplocation: v("shiplocation") || "",
      shiptel2: v("shiptel2") || "",
      shipstatecode: v("shipstatecode") || "",
      shiporigincode: v("shiporigincode") || "HYD",
      ShipDocType: v("ShipDocType") || "Aadhaar Number",
      GlobalLocationDropdown: "",
    },
    objConsignee: {
      consigdest: v("consigdest") || "United States of America (US)",
      hdnConsigdestCode: "US",
      consigcode: v("consigcode") || "",
      consigname: v("consigname") || v("consigName"),
      consigperson: v("consigperson") || v("consigName"),
      consigadd1: v("consigadd1"),
      consigadd2: v("consigadd2"),
      consigadd3: v("consigadd3"),
      consigadd4: "CA",
      consigpin: v("consigpin"),
      consigtel1: v("consigtel1") || v("consigmobile"),
      consigmobile: v("consigmobile"),
      consigfax: "",
      consigloc: v("consigloc") || "",
      consigmail: v("consigmail") || "",
      Ccountry: v("Ccountry") || "UNITED STATES",
      consigflight: "",
      consigflightcode: "",
      CongGSTNo: "",
      CongIECNo: "",
    },
    objGSTdata: {
      Terms: "",
      InvNo: "",
      InvDate: "",
      Gst_InvNo: "",
      GST_InvDate: "",
      MEIS_Scheme: false,
      Pay_on_IGST: false,
      e_Comm: false,
      Total_IGST: "0",
      Format: "",
      Bond_UT: "",
      Gst_Inv: false,
      Gift: "",
      Remark: "",
    },
    objWeights: {
      actl_weight: v("txtactualWeight") || "22.000",
      Pieces: "1",
      Vol_WeightL: v("Vol_WeightL") || "56",
      Vol_WeightW: v("Vol_WeightW") || "51",
      Vol_WeightH: v("Vol_WeightH") || "30",
      vol_weight: v("txtvolWeight") || "22.000",
      chrg_weight: v("txtchrgWeight") || "22.000",
      Vol_Division: "5000",
      Centimeter: "true",
      chkBagweight: "",
    },
    lstPerforma: [
      {
        BoxNo: "Box-1",
        Description: "GIFTS-ARTIFICIAL JEWELLERY",
        HSCode: "7117909000",
        Quantity: "25",
        Unit: "PCS",
        Rate: "100",
        Amount: "2500",
        Weight: "1",
      },
    ],
    lstWeightDetails: [
      {
        ActualWeight: "22.000",
        Vol_WeightL: "56",
        Vol_WeightW: "51",
        Vol_WeightH: "30",
      },
    ],
    awbChargesList: [],
    vendChargesList: [],
  };

  console.log("customer", shipEntrydata.objCustomer.custCode, "consignee", shipEntrydata.objConsignee.consigname);

  const save = await pf("/ShipEntry/AwbEntrySave", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ shipEntrydata: JSON.stringify(shipEntrydata) }),
  });
  console.log("save", save.text.slice(0, 1500));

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
  console.log("printawb", {
    ForwardingNo: bag.ForwardingNo,
    APIStatus: bag.APIStatus,
    APIError: bag.APIError,
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
