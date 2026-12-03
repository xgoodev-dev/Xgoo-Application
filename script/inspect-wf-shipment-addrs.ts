import "dotenv/config";
import { storage } from "../server/storage";

async function main() {
  for (const id of [
    "6458745c-7bbe-45a3-a87b-704cd00de335",
    "7a36c626-abe5-47ed-ace6-cbcd5fbb30da",
  ]) {
    const s = await storage.getShipment(id);
    if (!s) {
      console.log(id, "missing");
      continue;
    }
    console.log(
      JSON.stringify(
        {
          id,
          awb: s.awbNumber,
          bookingNumber: s.bookingNumber,
          partnerService: s.partnerService,
          partnerVendor: s.partnerVendor,
          partnerProduct: s.partnerProduct,
          receiverAddress: s.receiverAddress,
          receiverAddressLine2: s.receiverAddressLine2,
          receiverCity: s.receiverCity,
          receiverState: s.receiverState,
          receiverPincode: s.receiverPincode,
          receiverPhone: s.receiverPhone,
          receiverAlternatePhone: (s as any).receiverAlternatePhone,
          senderState: s.senderState,
          senderCity: s.senderCity,
          senderPincode: s.senderPincode,
          contentDescription: s.contentDescription,
          declaredValue: s.declaredValue,
          channelOrderId: s.channelOrderId,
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
