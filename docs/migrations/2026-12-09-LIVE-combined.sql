-- XGoo LIVE DB: everything added since 3 Dec 2026, in one file.
-- Every statement is IF NOT EXISTS / idempotent: safe to run even if parts are already applied.
-- Run in one go:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/migrations/2026-12-09-LIVE-combined.sql
BEGIN;

-- ===== 1. Shipment content category (general | documents | medicine) =====
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS content_category varchar(20) NOT NULL DEFAULT 'general';

-- Invoice number sequence (used by consolidated invoices)
CREATE TABLE IF NOT EXISTS booking_number_sequences (
  prefix varchar(32) PRIMARY KEY,
  next_seq integer NOT NULL DEFAULT 1,
  updated_at timestamp DEFAULT now()
);

-- ===== from docs/migrations/2026-12-04-shipment-from-to-customers.sql =====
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

-- ===== from docs/migrations/2026-12-04-shipment-whatsapp-notifications.sql =====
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

-- ===== from docs/migrations/2026-12-07-consolidated-invoices.sql =====
ALTER TABLE invoices ALTER COLUMN shipment_id DROP NOT NULL;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_type varchar(20) NOT NULL DEFAULT 'shipment';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS office_id varchar REFERENCES offices(id);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS branch_id varchar;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id varchar REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bill_to jsonb;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_start timestamp;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_end timestamp;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'issued';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_id varchar;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS updated_at timestamp DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_invoices_office_type ON invoices (office_id, invoice_type);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices (customer_id);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_mode varchar(10);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_value decimal(12, 2);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_amount decimal(12, 2) DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS gst_mode varchar(10);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS gst_value decimal(12, 2);
CREATE TABLE IF NOT EXISTS invoice_items (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id varchar NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  shipment_id varchar NOT NULL REFERENCES shipments(id),
  position integer NOT NULL DEFAULT 0,
  booking_number varchar(50) NOT NULL,
  awb_number varchar(100),
  shipped_at timestamp,
  origin varchar(255),
  destination varchar(255),
  receiver_name varchar(255),
  weight decimal(10, 2),
  subtotal decimal(12, 2) NOT NULL DEFAULT 0,
  gst_amount decimal(12, 2) NOT NULL DEFAULT 0,
  total_amount decimal(12, 2) NOT NULL DEFAULT 0,
  is_void boolean NOT NULL DEFAULT false,
  created_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items (invoice_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_items_active_shipment
  ON invoice_items (shipment_id) WHERE is_void = false;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS supply_type varchar(20) DEFAULT 'regular';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS lut_number varchar(60);

-- ===== from docs/migrations/2026-12-08-hub-staff-profiles.sql =====
CREATE TABLE IF NOT EXISTS hub_staff_profiles (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id varchar NOT NULL,
  branch_id varchar NOT NULL,
  name varchar(120) NOT NULL,
  phone varchar(20),
  email varchar(255),
  role varchar(40) NOT NULL DEFAULT 'counter',
  role_title varchar(80),
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  pin_hash varchar(255),
  pin_set_at timestamp,
  pin_failed_attempts integer NOT NULL DEFAULT 0,
  pin_locked_until timestamp,
  session_version integer NOT NULL DEFAULT 1,
  status varchar(20) NOT NULL DEFAULT 'active',
  last_active_at timestamp,
  created_by_name varchar(160),
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hub_staff_profiles_branch ON hub_staff_profiles (branch_id, status);
CREATE INDEX IF NOT EXISTS idx_hub_staff_profiles_office ON hub_staff_profiles (office_id);
CREATE TABLE IF NOT EXISTS hub_activity_log (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id varchar NOT NULL,
  branch_id varchar,
  actor_type varchar(20) NOT NULL,
  actor_id varchar,
  actor_name varchar(160) NOT NULL,
  account_user_id varchar,
  action varchar(80) NOT NULL,
  entity_type varchar(40),
  entity_id varchar(80),
  entity_label varchar(120),
  summary text NOT NULL,
  method varchar(8),
  path varchar(255),
  created_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hub_activity_office_time ON hub_activity_log (office_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_branch_time ON hub_activity_log (branch_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_actor ON hub_activity_log (actor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_hub_activity_entity ON hub_activity_log (entity_id);

-- ===== from docs/migrations/2026-12-09-booking-request-intake.sql =====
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

COMMIT;
