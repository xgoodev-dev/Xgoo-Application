-- Meta (Facebook / Instagram) Lead Ads → enquiries.
-- The server also creates these on first use (server/integrations/meta-leads.ts).
CREATE TABLE IF NOT EXISTS meta_lead_settings (
  office_id varchar PRIMARY KEY REFERENCES offices(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meta_lead_imports (
  leadgen_id varchar(64) PRIMARY KEY,
  office_id varchar NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  booking_request_id varchar,
  form_id varchar(64),
  page_id varchar(64),
  campaign_name text,
  ad_name text,
  lead_created_at timestamp,
  imported_at timestamp DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_lead_imports_office ON meta_lead_imports(office_id);

-- Google Sheet lead tracker import log (one row per sheet lead).
CREATE TABLE IF NOT EXISTS lead_sheet_imports (
  row_key varchar(200) PRIMARY KEY,
  office_id varchar NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  booking_request_id varchar,
  sheet_status varchar(60),
  sheet_fingerprint varchar(64),
  imported_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);
