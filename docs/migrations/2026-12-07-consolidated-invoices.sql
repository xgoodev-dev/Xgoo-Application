-- Consolidated invoices (bill a customer / business weekly or monthly for many shipments).
-- Extends the existing invoices table instead of adding a parallel one:
--   invoices.invoice_type = 'shipment'      -> today's one-invoice-per-shipment rows (unchanged)
--   invoices.invoice_type = 'consolidated'  -> one invoice per customer + period; shipment_id is NULL
--   invoice_items                           -> one line per shipment on a consolidated invoice
-- A partial unique index stops a shipment from being on two live consolidated invoices.
-- Cancelling an invoice marks its lines is_void = true, which frees those shipments again.
--
-- Safe to re-run (IF NOT EXISTS). No backfill: existing invoices become invoice_type 'shipment'.
-- The server also applies this on first use (ensureInvoiceColumns() in server/storage.ts).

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

-- Editable charges on consolidated invoices (fuel surcharge + GST, % or amount; shared/invoice-charges.ts).
-- NULL modes read as the defaults: no fuel, GST taken from the shipment lines.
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

-- Rollback (remove the schema.ts fields and ensureInvoiceColumns() first, or they come back on restart):
-- DROP TABLE IF EXISTS invoice_items;
-- DELETE FROM invoices WHERE invoice_type = 'consolidated';
-- ALTER TABLE invoices ALTER COLUMN shipment_id SET NOT NULL;
-- ALTER TABLE invoices DROP COLUMN IF EXISTS invoice_type, DROP COLUMN IF EXISTS office_id,
--   DROP COLUMN IF EXISTS branch_id, DROP COLUMN IF EXISTS customer_id, DROP COLUMN IF EXISTS bill_to,
--   DROP COLUMN IF EXISTS period_start, DROP COLUMN IF EXISTS period_end, DROP COLUMN IF EXISTS status,
--   DROP COLUMN IF EXISTS notes, DROP COLUMN IF EXISTS created_by_user_id, DROP COLUMN IF EXISTS updated_at;
-- Supply type (regular / SEZ under LUT / SEZ with IGST) and LUT ARN for the SEZ declaration.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS supply_type varchar(20) DEFAULT 'regular';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS lut_number varchar(60);
