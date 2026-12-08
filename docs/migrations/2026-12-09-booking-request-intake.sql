-- Customer booking link (counter QR / shared /book link / XGoo Go web).
-- The server also creates this at runtime (ensureBookingIntakeTable in server/link-booking.ts).
-- A side table, so existing booking_requests selects are unaffected.
CREATE TABLE IF NOT EXISTS booking_request_intake (
  booking_request_id varchar PRIMARY KEY REFERENCES booking_requests(id) ON DELETE CASCADE,
  collection_mode varchar(20),          -- store_drop | doorstep_pickup
  sender_type varchar(20),              -- individual | business
  company_name varchar(255),
  gst_number varchar(20),
  customer_lat decimal(10, 7),          -- where the customer was when they booked
  customer_lng decimal(10, 7),
  customer_accuracy_m integer,
  customer_location_source varchar(10), -- gps | manual
  customer_location_label text,
  customer_location_at timestamp,
  distance_to_store_m integer,          -- computed server-side from the store's lat/lng
  store_branch_id varchar,
  created_at timestamp DEFAULT now()
);
