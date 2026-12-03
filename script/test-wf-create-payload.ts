import "dotenv/config";
import type { Shipment } from "@shared/schema";
import {
  buildWorldFirstAwbBody,
  createWorldFirstShipment,
  getWorldFirstConfigFromEnv,
} from "../server/integrations/world-first";

/** Live create using the known-good address from TS4246655 create-time, with payload fixes. */
async function main() {
  const cfg = getWorldFirstConfigFromEnv();
  if (!cfg) throw new Error("missing WF config");

  const shipment = {
    id: "test-payload-fix",
    bookingNumber: `XGTST${Date.now().toString().slice(-8)}`,
    channelOrderId: "WF696",
    shipmentType: "international",
    destinationCountry: "United States of America",
    destinationCode: "US",
    originCode: "HYD",
    senderName: "D Venkata Satyavathi",
    senderContactName: "D Venkata Satyavathi",
    senderPhone: "9347138235",
    senderAddress: "113/D, Sector 5",
    senderAddressLine2: "Ukkunagaram, Pedagantyadu, PO Ukkunagaram",
    senderCity: "Visakhapatnam",
    senderState: "AP",
    senderPincode: "530032",
    senderCountry: "India",
    receiverName: "Shyam Sunder B",
    receiverContactName: "Shyam Sunder B",
    receiverPhone: "6504408384",
    receiverAlternatePhone: "+1 925-980-4715",
    receiverAddress: "629 burney creek pl",
    receiverAddressLine2: "SanRamon,CA 94582",
    receiverCity: "San Ramon",
    receiverState: "California",
    receiverPincode: "94582",
    receiverCountry: "United States of America",
    weight: "22.00",
    length: "56.00",
    width: "51.00",
    height: "30.00",
    chargeableWeight: "22.00",
    numberOfPieces: 1,
    contentDescription: "ARTIFICIAL JEWELLERY",
    declaredValue: "2800",
    partnerProduct: "INTL SAMPLE",
    partnerVendor: "UPS",
    partnerService: "WORLDWIDE EXPRESS SAVER",
    customsDocumentType: "csb4",
    incoTerms: "DAP",
    invoiceDate: "2026-12-02",
    currency: "INR",
    gstin: "605121104773",
    shipmentPurpose: "UNSOLICITED GIFT - NOT FOR SALE",
    products: [
      {
        id: "1",
        hsn: "7117909000",
        name: "GIFTS-ARTIFICIAL JEWELLERY",
        units: "25",
        weight: "1",
        unitPrice: "100",
      },
      {
        id: "2",
        hsn: "6702900000",
        name: "GIFTS-ARTIFICIAL FLOWERS",
        units: "10",
        weight: "1",
        unitPrice: "30",
      },
    ],
  } as unknown as Shipment;

  const body = buildWorldFirstAwbBody(shipment, cfg);
  console.log(
    "payload check",
    JSON.stringify(
      {
        CustomerRefNo: body.CustomerRefNo,
        ConsigneeState: body.ConsigneeState,
        ConsigneeAdd1: body.ConsigneeAdd1,
        ConsigneeAdd2: body.ConsigneeAdd2,
        ConsigneeCity: body.ConsigneeCity,
        ConsigneeMobile: body.ConsigneeMobile,
        ConsigneeTelno: body.ConsigneeTelno,
        ShipperState: body.ShipperState,
        CSBType: body.CSBType,
        TermofInvoice: body.TermofInvoice,
        Firm: (body.ManifestGstDetails as any)?.Firm,
        Format: (body.ManifestGstDetails as any)?.Format,
        ShipmentValue: body.ShipmentValue,
        ServiceName: body.ServiceName,
        VendorName: body.VendorName,
        ProductCode: body.ProductCode,
      },
      null,
      2,
    ),
  );

  if (process.argv.includes("--create")) {
    const result = await createWorldFirstShipment(cfg, shipment);
    console.log("create result", JSON.stringify(result, null, 2).slice(0, 2000));
  } else {
    console.log("Pass --create to POST a live AWB");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
