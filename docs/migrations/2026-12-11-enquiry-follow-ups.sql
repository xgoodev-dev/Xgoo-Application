-- Enquiry follow-up reminders ("call me on the 20th", "check back in 1–2 weeks").
-- One open follow-up per enquiry; open while follow_up_done_at IS NULL.
-- Safe to run more than once. The server also adds these on startup
-- (ensureEnquiryFollowUpColumns in server/enquiry-follow-ups.ts).
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_at timestamptz;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_all_day boolean NOT NULL DEFAULT false;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_note varchar(500);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_set_by_name varchar(160);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_set_at timestamptz;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_done_at timestamptz;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS follow_up_done_by_name varchar(160);

CREATE INDEX IF NOT EXISTS idx_booking_requests_follow_up
  ON booking_requests (office_id, follow_up_at)
  WHERE follow_up_at IS NOT NULL AND follow_up_done_at IS NULL;
