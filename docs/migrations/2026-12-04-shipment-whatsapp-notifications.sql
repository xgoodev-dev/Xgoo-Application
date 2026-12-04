-- Shipment-booked WhatsApp log / idempotency (one row per shipment + recipient role).
-- The server also creates this at startup (ensureShipmentWhatsappTable in server/shipment-whatsapp.ts).
CREATE TABLE IF NOT EXISTS shipment_whatsapp_notifications (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id varchar NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  recipient_role varchar(20) NOT NULL,          -- sender | receiver
  phone varchar(20),                            -- E.164
  status varchar(20) NOT NULL DEFAULT 'pending', -- pending | sent | dry_run | skipped | failed
  trigger varchar(40),
  template_name varchar(255),
  message_id varchar(255),
  error text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipment_whatsapp_notifications_role
  ON shipment_whatsapp_notifications (shipment_id, recipient_role);
