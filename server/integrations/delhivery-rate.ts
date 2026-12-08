import {
  calculateDelhiveryShippingCost,
  getDelhiveryConfigFromEnv,
  type DelhiveryCostEstimateResult,
} from "./delhivery";
import { rateDelhiveryOneShipment } from "./delhivery-one-mcp";

export interface DelhiveryFreightQuoteInput {
  originPin: string;
  destPin: string;
  chargeableGrams: number;
  express?: boolean;
  codAmount?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  packageType?: "document" | "package";
}

/**
 * Live Delhivery freight for a B2C shipment.
 * Delhivery One's rate card is tried first: it is the price Delhivery One shows on the order, and the
 * classic `kinko/v1/invoice/charges` API rejects our API token ("Invalid token") even though the
 * same token works for pincode and booking calls. The classic API stays as a fallback.
 */
export async function quoteDelhiveryFreight(
  input: DelhiveryFreightQuoteInput,
): Promise<DelhiveryCostEstimateResult> {
  const cod = input.codAmount != null && input.codAmount > 0;
  let oneError: unknown = null;
  try {
    const rate = await rateDelhiveryOneShipment({
      awb: null,
      originPin: input.originPin,
      destinationPin: input.destPin,
      weightKg: Math.max(1, input.chargeableGrams) / 1000,
      express: input.express,
      codAmount: cod ? input.codAmount : null,
      lengthCm: input.lengthCm,
      breadthCm: input.widthCm,
      heightCm: input.heightCm,
    });
    if (rate) {
      return {
        totalAmount: rate.totalAmount,
        grossAmount: rate.grossAmount ?? undefined,
        gstAmount: rate.gstAmount ?? undefined,
        raw: rate,
      };
    }
  } catch (error) {
    oneError = error;
  }

  const config = getDelhiveryConfigFromEnv();
  if (!config) {
    throw oneError instanceof Error ? oneError : new Error("Delhivery rate API is not configured.");
  }
  try {
    return await calculateDelhiveryShippingCost(config, {
      md: input.express ? "E" : "S",
      cgm: Math.max(1, Math.round(input.chargeableGrams)),
      o_pin: input.originPin,
      d_pin: input.destPin,
      ss: "Delivered",
      pt: cod ? "COD" : "Pre-paid",
      l: input.lengthCm ?? undefined,
      b: input.widthCm ?? undefined,
      h: input.heightCm ?? undefined,
      ipkg_type: input.packageType === "document" ? "flyer" : "box",
    });
  } catch (error) {
    if (oneError instanceof Error) {
      throw new Error(`${oneError.message} · ${error instanceof Error ? error.message : "classic rate API failed"}`);
    }
    throw error;
  }
}
