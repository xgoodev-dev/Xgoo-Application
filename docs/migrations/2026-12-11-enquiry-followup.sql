-- Enquiry follow-up after the call: staff notes, agreed price, WhatsApp confirmation.
-- The server also adds these on startup (ensureBookingPackageColumns in server/storage.ts).
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS staff_notes text;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS agreed_price decimal(12, 2);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS needed_by varchar(60);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_status varchar(20);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_sent_at timestamp;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS confirmation_error text;
