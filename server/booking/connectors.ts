import {
  delhiveryAccountLabel,
  isDelhiveryB2bShipment,
  isDelhiveryPartner,
  parseDelhiveryAccountMode,
} from "@shared/delhivery";
import { partnerPortalMismatch } from "@shared/partner-portal";
import { resolvePartnerPortalUrl } from "@shared/partner-sync";
import type { CourierPartner } from "@shared/schema";
import {
  checkDelhiveryPincode,
  createDelhiveryShipment,
  fetchDelhiveryPackingSlipUrl,
  getDelhiveryConfigFromEnv,
  pingDelhiveryApi,
  requestDelhiveryPickup,
} from "../integrations/delhivery";
import {
  createDelhiveryB2bShipment,
  fetchDelhiveryB2bLabelUrl,
  getDelhiveryB2bConfigFromEnv,
} from "../integrations/delhivery-b2b";
import type { ConnectorContext, ConnectorResult, CourierConnector } from "./connector";

export const delhiveryApiConnector: CourierConnector = {
  id: "delhivery_api",
  method: "api",
  async testConnection() {
    const config = getDelhiveryConfigFromEnv();
    if (!config) {
      return {
        ok: false,
        message:
          "Delhivery API is not configured. Set DELHIVERY_API_TOKEN and DELHIVERY_PICKUP_LOCATION from Delhivery One → Settings → API and MCP Setup (the API token, not the MCP JSON).",
      };
    }
    return pingDelhiveryApi(config);
  },
  async createShipment(ctx: ConnectorContext): Promise<ConnectorResult> {
    if (!isDelhiveryPartner(ctx.partner.code, ctx.partner.name)) {
      return { ok: false, status: "booking_failed", error: "This API connector only supports Delhivery." };
    }

    const existingAwb = ctx.shipment.externalAwb?.trim();
    if (existingAwb) {
      await ctx.log("duplicate_check", `Shipment already has partner AWB ${existingAwb}`);
      return { ok: true, status: "booked", awb: existingAwb, bookingReference: existingAwb };
    }

    const accountMode = parseDelhiveryAccountMode(ctx.shipment.partnerProduct);
    const accountLabel = delhiveryAccountLabel(accountMode);
    const pickupFallback = getDelhiveryConfigFromEnv()?.pickupLocation || "";
    const pickupName = (ctx.shipment.pickupLocationName || pickupFallback).trim();
    if (!pickupName) {
      return {
        ok: false,
        status: "booking_failed",
        error: "Select a Delhivery pickup location before booking.",
      };
    }

    if (isDelhiveryB2bShipment(ctx.shipment)) {
      const b2b = getDelhiveryB2bConfigFromEnv();
      if (!b2b) {
        return {
          ok: false,
          status: "booking_failed",
          error:
            "B2B Surface is not configured. Add DELHIVERY_B2B_API_TOKEN from Delhivery One → Developer Portal → B2B API, then restart the server.",
        };
      }
      if (!(ctx.shipment.invoiceNumber || "").trim()) {
        return {
          ok: false,
          status: "booking_failed",
          error: "B2B Surface bookings require an invoice number.",
        };
      }
      await ctx.log("connecting", `Creating Delhivery ${accountLabel} LR at ${pickupName}`);
      const result = await createDelhiveryB2bShipment(b2b, {
        shipment: ctx.shipment,
        pickupLocation: pickupName,
      });
      await ctx.log("booked", `Delhivery B2B assigned LRN ${result.lrn}`);

      let labelUrl: string | undefined;
      try {
        const slip = await fetchDelhiveryB2bLabelUrl(b2b, result.lrn);
        if (slip) {
          labelUrl = slip;
          await ctx.log("label", "Delhivery B2B shipping label is ready");
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "B2B label unavailable";
        await ctx.log("label", message, "warn");
      }

      return {
        ok: true,
        status: "booked",
        awb: result.lrn,
        bookingReference: result.lrn,
        labelUrl,
      };
    }

    const config = getDelhiveryConfigFromEnv();
    if (!config) {
      return {
        ok: false,
        status: "booking_failed",
        error:
          "Delhivery C2C API is not configured. Add DELHIVERY_API_TOKEN and DELHIVERY_PICKUP_LOCATION, then restart the server.",
      };
    }

    const destPin = (ctx.shipment.receiverPincode ?? "").trim();
    const paymentMode = ctx.shipment.orderPaymentType === "cod" ? "cod" : "prepaid";
    await ctx.log("serviceability", `Checking Delhivery ${paymentMode} serviceability for ${destPin}`);
    const pinCheck = await checkDelhiveryPincode(config, destPin, paymentMode);
    if (!pinCheck.serviceable) {
      return { ok: false, status: "booking_failed", error: pinCheck.message };
    }

    const bookingConfig = { ...config, pickupLocation: pickupName };
    await ctx.log("connecting", `Creating Delhivery ${accountLabel} order at ${pickupName}`);
    const result = await createDelhiveryShipment(bookingConfig, {
      shipment: ctx.shipment,
      pickupLocation: pickupName,
    });
    await ctx.log("booked", `Delhivery assigned waybill ${result.waybill}`);

    let labelUrl: string | undefined;
    try {
      const slip = await fetchDelhiveryPackingSlipUrl(config, result.waybill);
      if (slip) {
        labelUrl = slip;
        await ctx.log("label", "Delhivery packing slip is ready");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Packing slip unavailable";
      await ctx.log("label", message, "warn");
    }

    if (!bookingConfig.skipPickup) {
      try {
        const pickup = await requestDelhiveryPickup(bookingConfig, ctx.shipment.numberOfPieces ?? 1);
        await ctx.log(
          "pickup",
          pickup.pickupId
            ? `Pickup requested (id ${pickup.pickupId})`
            : "Pickup requested on Delhivery",
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pickup request failed";
        await ctx.log("pickup", `${message} AWB ${result.waybill} is still booked.`, "warn");
      }
    } else {
      await ctx.log("pickup", "Pickup request skipped (DELHIVERY_SKIP_PICKUP).");
    }

    return {
      ok: true,
      status: "booked",
      awb: result.waybill,
      bookingReference: result.waybill,
      labelUrl,
    };
  },
};

export const browserAssistConnector: CourierConnector = {
  id: "browser_assist",
  method: "browser_automation",
  async testConnection(partner: CourierPartner) {
    const url = resolvePartnerPortalUrl(partner);
    if (!url) {
      return {
        ok: false,
        message: "No booking portal URL is set for this partner.",
      };
    }
    const mismatch = partnerPortalMismatch(partner, url);
    if (mismatch) {
      return { ok: false, message: mismatch };
    }
    return {
      ok: true,
      message: `Portal ready for ${partner.name}: ${url}. Test connection does not open the site. On a shipment, click Book shipment, log in on that portal, then Autofill. Unattended website login is not used.`,
    };
  },
  async createShipment(ctx: ConnectorContext): Promise<ConnectorResult> {
    const url = resolvePartnerPortalUrl(ctx.partner);
    await ctx.log(
      "browser_assist",
      url
        ? `Operator must complete booking on ${url}. Unattended website automation is not implemented.`
        : "Operator must complete booking on the partner portal. No portal URL is configured.",
    );
    return {
      ok: true,
      status: "action_required",
      reason: url
        ? `Open ${ctx.partner.name} and finish booking in the partner portal. Capture the AWB when done.`
        : `Set a booking portal URL for ${ctx.partner.name}, then complete the booking manually.`,
      nextAction: "browser",
    };
  },
};

export const emailConnector: CourierConnector = {
  id: "email",
  method: "email",
  async testConnection() {
    return { ok: false, message: "Email booking is not implemented yet." };
  },
  async createShipment(ctx: ConnectorContext): Promise<ConnectorResult> {
    await ctx.log("email", "Email booking is not implemented. Use manual AWB capture.");
    return {
      ok: true,
      status: "action_required",
      reason: "Email booking is not available yet. Book with the partner and paste the AWB.",
      nextAction: "manual",
    };
  },
};

export const manualConnector: CourierConnector = {
  id: "manual",
  method: "manual",
  async testConnection() {
    return { ok: true, message: "Manual booking is ready. Operators paste the partner AWB after booking." };
  },
  async createShipment(ctx: ConnectorContext): Promise<ConnectorResult> {
    await ctx.log("manual", "Manual booking selected. Waiting for operator AWB.");
    return {
      ok: true,
      status: "action_required",
      reason: `Book this shipment on ${ctx.partner.name} and paste the AWB in Partner sync.`,
      nextAction: "manual",
    };
  },
};

export const disabledConnector: CourierConnector = {
  id: "disabled",
  method: "disabled",
  async testConnection() {
    return { ok: false, message: "Booking is disabled for this partner." };
  },
  async createShipment(ctx: ConnectorContext): Promise<ConnectorResult> {
    await ctx.log("disabled", "Booking method is disabled for this partner.", "error");
    return {
      ok: false,
      status: "booking_failed",
      error: `Automated booking is disabled for ${ctx.partner.name}.`,
    };
  },
};

export function getConnectorForMethod(method: CourierConnector["method"]): CourierConnector {
  switch (method) {
    case "api":
      return delhiveryApiConnector;
    case "browser_automation":
      return browserAssistConnector;
    case "email":
      return emailConnector;
    case "manual":
      return manualConnector;
    case "disabled":
      return disabledConnector;
  }
}
