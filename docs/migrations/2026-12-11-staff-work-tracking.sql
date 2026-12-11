-- Staff work tracking: enquiry owner, shipment tasks (packing/handling), daily presence.
-- The server also creates these at runtime (server/staff-work.ts, ensureBookingPackageColumns).
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_staff_id varchar;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_staff_name varchar(160);
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS assigned_at timestamp;

CREATE TABLE IF NOT EXISTS staff_tasks (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  office_id varchar NOT NULL,
  branch_id varchar,
  entity_type varchar(40) NOT NULL,
  entity_id varchar NOT NULL,
  entity_label varchar(120),
  task varchar(40) NOT NULL,
  staff_type varchar(20) NOT NULL DEFAULT 'staff',
  staff_id varchar,
  staff_name varchar(160),
  status varchar(20) NOT NULL DEFAULT 'assigned',
  notes text,
  assigned_by_name varchar(160),
  assigned_at timestamp DEFAULT now(),
  done_at timestamp,
  done_by_id varchar,
  done_by_name varchar(160),
  created_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_tasks_entity ON staff_tasks (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_staff_tasks_staff ON staff_tasks (staff_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_tasks_done_by ON staff_tasks (done_by_id, done_at);

CREATE TABLE IF NOT EXISTS staff_presence (
  actor_type varchar(20) NOT NULL,
  actor_id varchar NOT NULL,
  day date NOT NULL,
  office_id varchar NOT NULL,
  branch_id varchar,
  actor_name varchar(160),
  first_seen timestamp NOT NULL DEFAULT now(),
  last_seen timestamp NOT NULL DEFAULT now(),
  active_minutes integer NOT NULL DEFAULT 0,
  PRIMARY KEY (actor_type, actor_id, day)
);

ALTER TABLE staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_presence ENABLE ROW LEVEL SECURITY;

-- General tasks, departments, attendance (Start / End day) and leave (server/staff-hr.ts).
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS title varchar(200);
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS department varchar(40);
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS priority varchar(10) NOT NULL DEFAULT 'normal';
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS started_at timestamp;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS update_note text;

CREATE TABLE IF NOT EXISTS staff_work_settings (
  actor_type varchar(20) NOT NULL,
  actor_id varchar NOT NULL,
  office_id varchar NOT NULL,
  departments jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamp DEFAULT now(),
  PRIMARY KEY (actor_type, actor_id)
);

CREATE TABLE IF NOT EXISTS staff_attendance (
  actor_type varchar(20) NOT NULL,
  actor_id varchar NOT NULL,
  day date NOT NULL,
  office_id varchar NOT NULL,
  branch_id varchar,
  actor_name varchar(160),
  check_in timestamp,
  check_out timestamp,
  check_in_note text,
  check_out_note text,
  updated_at timestamp DEFAULT now(),
  PRIMARY KEY (actor_type, actor_id, day)
);

CREATE TABLE IF NOT EXISTS staff_leave_requests (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  office_id varchar NOT NULL,
  branch_id varchar,
  actor_type varchar(20) NOT NULL,
  actor_id varchar NOT NULL,
  actor_name varchar(160) NOT NULL,
  leave_type varchar(20) NOT NULL DEFAULT 'casual',
  from_date date NOT NULL,
  to_date date NOT NULL,
  half_day boolean NOT NULL DEFAULT false,
  reason text,
  status varchar(20) NOT NULL DEFAULT 'pending',
  reviewed_by_name varchar(160),
  reviewed_at timestamp,
  review_note text,
  created_at timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_leave_actor ON staff_leave_requests (actor_type, actor_id, from_date);
CREATE INDEX IF NOT EXISTS idx_staff_leave_office ON staff_leave_requests (office_id, status);

ALTER TABLE staff_work_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_leave_requests ENABLE ROW LEVEL SECURITY;
