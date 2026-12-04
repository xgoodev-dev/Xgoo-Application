-- XGoo live DB: dual party customers on shipments (From / To)
-- Safe to re-run (IF NOT EXISTS). No backfill.
--
-- From (shipper)  → booked_by_customer_id  — who asked XGoo to move the parcel
-- To (consignee)  → receiver_customer_id   — who receives the parcel
--
-- Counter QR / in-store drop-in / WhatsApp OTP do NOT need schema changes
-- (booking_requests.source already stores values like hub_qr / hub_counter_drop).

ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS booked_by_customer_id varchar
  REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_booked_by_customer
  ON shipments (booked_by_customer_id);

ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS receiver_customer_id varchar
  REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_receiver_customer
  ON shipments (receiver_customer_id);

-- Optional verify:
-- SELECT column_name
-- FROM information_schema.columns
-- WHERE table_name = 'shipments'
--   AND column_name IN ('booked_by_customer_id', 'receiver_customer_id');
