import type { CourierPartner, Shipment } from "@shared/schema";
import type { BookingValidationIssue } from "@shared/booking-engine";
import { resolveBookingMethod } from "@shared/booking-engine";
import { isDelhiveryB2bShipment, isDelhiveryPartner } from "@shared/delhivery";
import { erpCourierBrand, isErpPortalCourier, isPaperShipperCourier } from "@shared/erp-courier";
import { isWorldFirstPartner } from "@shared/world-first";
import { getDelhiveryConfigFromEnv } from "../integrations/delhivery";
import { getDelhiveryB2bConfigFromEnv } from "../integrations/delhivery-b2b";
import { getErpCourierConfig } from "../integrations/erp-courier-portal";
import { getWorldFirstConfigFromEnv } from "../integrations/world-first";

function digits(value: string | null | undefined): string {
  return (value || "").replace(/\D/g, "");
}

export function validateShipmentForBooking(
  shipment: Shipment,
  partner: CourierPartner | null | undefined,
): BookingValidationIssue[] {
  const issues: BookingValidationIssue[] = [];

  if (!partner) {
    issues.push({ code: "partner_missing", message: "Select a courier partner before booking." });
    return issues;
  }

  if (partner.isActive === false) {
    issues.push({ code: "partner_inactive", message: `${partner.name} is inactive.` });
  }

  const method = resolveBookingMethod(partner);
  if (method === "disabled") {
    issues.push({ code: "partner_disabled", message: `Booking is disabled for ${partner.name}.` });
  }

  if (!(shipment.senderName || "").trim()) {
    issues.push({ code: "sender_name", message: "Sender name is missing.", field: "senderName" });
  }
  if (digits(shipment.senderPhone).length < 10) {
    issues.push({
      code: "sender_phone",
      message: "Sender phone must have at least 10 digits.",
      field: "senderPhone",
    });
  }
  if (!(shipment.senderAddress || "").trim()) {
    issues.push({ code: "sender_address", message: "Sender address is missing.", field: "senderAddress" });
  }

  if (!(shipment.receiverName || "").trim()) {
    issues.push({ code: "receiver_name", message: "Receiver name is missing.", field: "receiverName" });
  }
  if (digits(shipment.receiverPhone).length < 10) {
    issues.push({
      code: "receiver_phone",
      message: "Receiver phone must have at least 10 digits.",
      field: "receiverPhone",
    });
  }
  if (!(shipment.receiverAddress || "").trim()) {
    issues.push({
      code: "receiver_address",
      message: "Receiver address is missing.",
      field: "receiverAddress",
    });
  }

  const senderPin = (shipment.senderPincode || "").trim();
  if (senderPin && !/^\d{6}$/.test(senderPin)) {
    issues.push({
      code: "sender_pincode",
      message: "Sender pincode must be 6 digits.",
      field: "senderPincode",
    });
  }
  const receiverPin = (shipment.receiverPincode || "").trim();
  const isInternational = shipment.shipmentType === "international";
  if (receiverPin && !isInternational && !/^\d{6}$/.test(receiverPin)) {
    issues.push({
      code: "receiver_pincode",
      message: "Receiver pincode must be 6 digits.",
      field: "receiverPincode",
    });
  }

  if (method === "api" && isDelhiveryPartner(partner.code, partner.name)) {
    if (!receiverPin) {
      issues.push({
        code: "receiver_pincode",
        message: "Delhivery booking needs a 6-digit destination pincode.",
        field: "receiverPincode",
      });
    }
    if (!senderPin) {
      issues.push({
        code: "sender_pincode",
        message: "Delhivery booking needs a 6-digit pickup pincode.",
        field: "senderPincode",
      });
    }
  }

  if (method === "api" && isWorldFirstPartner(partner.code, partner.name)) {
    if (!receiverPin) {
      issues.push({
        code: "receiver_pincode",
        message: isInternational
          ? "World First booking needs a destination postcode."
          : "World First booking needs a 6-digit destination pincode.",
        field: "receiverPincode",
      });
    }
    if (!(shipment.senderCity || "").trim()) {
      issues.push({
        code: "sender_city",
        message: "World First booking needs an origin city.",
        field: "senderCity",
      });
    }
    if (!(shipment.receiverCity || "").trim()) {
      issues.push({
        code: "receiver_city",
        message: "World First booking needs a destination city.",
        field: "receiverCity",
      });
    }
    if (!(shipment.contentDescription || "").trim()) {
      issues.push({
        code: "content",
        message: "World First booking needs a contents description.",
        field: "contentDescription",
      });
    }
  }

  const weight = Number.parseFloat(String(shipment.weight ?? "0"));
  if (!Number.isFinite(weight) || weight <= 0) {
    issues.push({ code: "weight", message: "Package weight is required.", field: "weight" });
  }

  if (isPaperShipperCourier(partner.code, partner.name) && !(shipment.awbNumber || shipment.externalAwb || "").trim()) {
    issues.push({
      code: "awb",
      message: `Enter the physical ${partner.name} AWB from the shipper.`,
      field: "awbNumber",
    });
  }

  if (method === "api" && isErpPortalCourier(partner.code, partner.name)) {
    const photos = shipment.packagePhotoUrls || [];
    if (photos.length < 1) {
      issues.push({
        code: "photos",
        message: `${partner.name} needs parcel photos before Hub can update their portal.`,
        field: "packagePhotoUrls",
      });
    }
  }

  if (method === "api") {
    if (isDelhiveryPartner(partner.code, partner.name)) {
      if (isDelhiveryB2bShipment(shipment)) {
        if (!getDelhiveryB2bConfigFromEnv()) {
          issues.push({
            code: "api_not_configured",
            message: "Delhivery B2B Surface is not configured. Set DELHIVERY_B2B_API_TOKEN on the server.",
          });
        }
        if (!(shipment.invoiceNumber || "").trim()) {
          issues.push({
            code: "invoice_number",
            message: "Delhivery B2B Surface bookings need an invoice number.",
            field: "invoiceNumber",
          });
        }
      } else if (!getDelhiveryConfigFromEnv()) {
        issues.push({
          code: "api_not_configured",
          message: "Delhivery API credentials are not configured on the server.",
        });
      }
      if (shipment.orderPaymentType === "cod" && !(Number.parseFloat(String(shipment.collectableAmount ?? "")) > 0)) {
        issues.push({
          code: "collectable_amount",
          message: "Delhivery COD bookings need a collectable amount above 0.",
          field: "collectableAmount",
        });
      }
    }
    if (isWorldFirstPartner(partner.code, partner.name) && !getWorldFirstConfigFromEnv()) {
      issues.push({
        code: "api_not_configured",
        message: "World First API credentials are not configured on the server.",
      });
    }
    const erpBrand = erpCourierBrand(partner.code, partner.name);
    if (erpBrand && !getErpCourierConfig(erpBrand)) {
      issues.push({
        code: "api_not_configured",
        message: `${partner.name} portal credentials are not configured on the server.`,
      });
    }
  }

  if (method === "browser_automation" && partner.automationEnabled === false) {
    issues.push({
      code: "automation_off",
      message: `Browser assist is turned off for ${partner.name}.`,
    });
  }

  return issues;
}
