-- Hub staff profiles (PIN sign-in, roles, page permissions) and the Hub activity log.
-- Also created at runtime by ensureHubStaffTables() in server/hub-staff.ts.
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
