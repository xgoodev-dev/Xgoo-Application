import "dotenv/config";
import { storage } from "../server/storage";
import { buildWorldFirstAwbBody, getWorldFirstConfigFromEnv } from "../server/integrations/world-first";

async function main() {
  const s = await storage.getShipment("6458745c-7bbe-45a3-a87b-704cd00de335");
  if (!s) throw new Error("missing");
  const interesting = Object.fromEntries(
    Object.entries(s).filter(([k, v]) => {
      if (v == null || v === "") return false;
      return /address|city|state|pin|phone|name|country|partner|product|content|value|invoice|channel|gst|document|destin|origin|booking|awb|weight|piece/i.test(
        k,
      );
    }),
  );
  console.log("shipment fields", JSON.stringify(interesting, null, 2));
  const cfg = getWorldFirstConfigFromEnv()!;
  const body = buildWorldFirstAwbBody(s, cfg);
  console.log(
    "body party",
    JSON.stringify(
      {
        ShipperState: body.ShipperState,
        ShipperCity: body.ShipperCity,
        ShipperPin: body.ShipperPin,
        ShipperMobile: body.ShipperMobile,
        ShipperTelno: body.ShipperTelno,
        ConsigneeName: body.ConsigneeName,
        ConsigneeAdd1: body.ConsigneeAdd1,
        ConsigneeAdd2: body.ConsigneeAdd2,
        ConsigneeCity: body.ConsigneeCity,
        ConsigneeState: body.ConsigneeState,
        ConsigneePin: body.ConsigneePin,
        ConsigneeMobile: body.ConsigneeMobile,
        ConsigneeTelno: body.ConsigneeTelno,
        ProductCode: body.ProductCode,
        VendorName: body.VendorName,
        ServiceName: body.ServiceName,
        Content: body.Content,
        ShipmentValue: body.ShipmentValue,
        DocumentType: body.DocumentType,
        DocumentNumber: body.DocumentNumber,
        Performa: body.Performa,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
