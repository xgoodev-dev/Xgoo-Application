import "dotenv/config";
import type { Shipment } from "@shared/schema";
import {
  buildWorldFirstAwbBody,
  getWorldFirstConfigFromEnv,
  createWorldFirstShipment,
} from "../server/integrations/world-first";

async function tryCreate(label: string, patch: Partial<Record<string, unknown>>) {
  const cfg = getWorldFirstConfigFromEnv()!;
  const shipment = {
    id: `test-${label}`,
    bookingNumber: `XG${label}${Date.now().toString().slice(-6)}`,
    channelOrderId: "WF696",
    shipmentType: "international",
    destinationCountry: "United States of America",
    destinationCode: "US",
    originCode: "HYD",
    senderName: "D Venkata Satyavathi",
    senderPhone: "9347138235",
    senderAddress: "113/D, Sector 5",
    senderAddressLine2: "Ukkunagaram",
    senderCity: "Visakhapatnam",
    senderState: "ANDHRA PRADESH",
    senderPincode: "530032",
    senderCountry: "India",
    receiverName: "Shyam Sunder Banala",
    receiverPhone: "6504408384",
    receiverAlternatePhone: "+1 925-980-4715",
    receiverAddress: "629 burney creek pl",
    receiverAddressLine2: "San Ramon",
    receiverCity: "San Ramon",
    receiverState: "CA",
    receiverPincode: "94582",
    receiverCountry: "United States of America",
    weight: "22.00",
    length: "56",
    width: "51",
    height: "30",
    numberOfPieces: 1,
    contentDescription: "ARTIFICIAL JEWELLERY",
    declaredValue: "1650",
    partnerProduct: "INTL SAMPLE",
    partnerVendor: "UPS",
    partnerService: "WORLDWIDE EXPRESS SAVER",
    customsDocumentType: "csb4",
    incoTerms: "",
    gstin: "605121104773",
    shipmentPurpose: "UNSOLICITED GIFT - NOT FOR SALE",
    products: [
      { hsn: "7117909000", name: "GIFTS-ARTIFICIAL JEWELLERY", units: "25", weight: "1", unitPrice: "66" },
    ],
  } as unknown as Shipment;

  const body = buildWorldFirstAwbBody(shipment, cfg);
  Object.assign(body, patch);
  console.log("\n===", label, "VendorName", body.VendorName, "CompanyCode", body.CompanyCode);

  const res = await fetch(`${cfg.baseUrl}/api/v1/Awbentry/Awbentry`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json();
  const bag = json.Response || json;
  console.log({
    AWBNo: bag.AWBNo,
    ForwardingNo: bag.ForwardingNo,
    APIStatus: bag.APIStatus,
    APIError: bag.APIError,
    Api: bag.Api,
    Message: bag.Message,
    Error: bag.Error,
  });
  return bag.AWBNo as string | undefined;
}

async function main() {
  // Try alternate vendor naming that might select UPSAUTH
  await tryCreate("V1", {});
  await tryCreate("V2", { VendorName: "UPSAUTH", CompanyCode: "UPSAUTH" });
  await tryCreate("V3", { VendorName: "UPS", CompanyCode: "UPS", /* @ts-expect-error */ ApiName: "UPSAUTH", APIName: "UPSAUTH", hdnapi_name: "UPSAUTH" });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
