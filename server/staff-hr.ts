/**
 * Staff HR basics: departments, general tasks, attendance (start / end of day) and leave.
 *
 * Tasks live in staff_tasks (see staff-work.ts). Shipment tasks have entity_type "shipment";
 * general work (sales calls, marketing posts, stock count…) has entity_type "general".
 * Attendance combines the explicit Start day / End day buttons with app presence, and
 * approved leave. Everything here is keyed by (actor_type, actor_id) so it works for
 * staff profiles, Hub logins and pickup partners alike.
 */
import { sql } from "drizzle-orm";
import { db } from "./db";
import { ensureStaffWorkTables, rowsOf, TIME_ZONE, dayKey } from "./staff-work";

export const DEPARTMENTS = {
  packing: "Packing",
  pickup: "Pickup & delivery",
  operations: "Operations",
  sales: "Sales",
  marketing: "Marketing",
  accounts: "Accounts",
  management: "Management",
  customer_support: "Customer support",
} as const;
export type Department = keyof typeof DEPARTMENTS;

export const LEAVE_TYPES = {
  casual: "Casual leave",
  sick: "Sick leave",
  earned: "Earned / paid leave",
  unpaid: "Unpaid leave",
  comp_off: "Comp off",
  other: "Other",
} as const;

let ready: Promise<void> | null = null;

export function ensureStaffHrTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await ensureStaffWorkTables();
      await db.execute(sql`
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS title varchar(200);
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS department varchar(40);
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS due_date date;
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS priority varchar(10) NOT NULL DEFAULT 'normal';
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS started_at timestamp;
        ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS update_note text;
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS staff_work_settings (
          actor_type varchar(20) NOT NULL,
          actor_id varchar NOT NULL,
          office_id varchar NOT NULL,
          departments jsonb NOT NULL DEFAULT '[]'::jsonb,
          updated_at timestamp DEFAULT now(),
          PRIMARY KEY (actor_type, actor_id)
        )
      `);
      await db.execute(sql`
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
        )
      `);
      await db.execute(sql`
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
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_staff_leave_actor ON staff_leave_requests (actor_type, actor_id, from_date)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_staff_leave_office ON staff_leave_requests (office_id, status)`);
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

export type Actor = { type: string; id: string; name: string; officeId: string; branchId: string | null };

/* ------------------------------ Departments ------------------------------ */

export async function getDepartments(actorType: string, actorId: string): Promise<string[]> {
  await ensureStaffHrTables();
  const row = rowsOf<{ departments: unknown }>(
    await db.execute(sql`SELECT departments FROM staff_work_settings WHERE actor_type = ${actorType} AND actor_id = ${actorId}`),
  )[0];
  return Array.isArray(row?.departments) ? (row!.departments as string[]) : [];
}

export async function departmentsFor(officeId: string): Promise<Map<string, string[]>> {
  await ensureStaffHrTables();
  const rows = rowsOf<{ actor_type: string; actor_id: string; departments: unknown }>(
    await db.execute(sql`SELECT actor_type, actor_id, departments FROM staff_work_settings WHERE office_id = ${officeId}`),
  );
  return new Map(rows.map((r) => [`${r.actor_type}:${r.actor_id}`, Array.isArray(r.departments) ? (r.departments as string[]) : []]));
}

export async function setDepartments(officeId: string, actorType: string, actorId: string, departments: string[]) {
  await ensureStaffHrTables();
  const clean = Array.from(new Set(departments.filter((d) => d in DEPARTMENTS)));
  await db.execute(sql`
    INSERT INTO staff_work_settings (actor_type, actor_id, office_id, departments, updated_at)
    VALUES (${actorType}, ${actorId}, ${officeId}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (actor_type, actor_id) DO UPDATE SET departments = EXCLUDED.departments, updated_at = now()
  `);
  return clean;
}

/* -------------------------------- Tasks ---------------------------------- */

export type GeneralTask = {
  id: string;
  branch_id: string | null;
  entity_type: string;
  entity_id: string;
  entity_label: string | null;
  task: string;
  title: string | null;
  department: string | null;
  due_date: string | null;
  priority: string;
  staff_type: string;
  staff_id: string | null;
  staff_name: string | null;
  status: string;
  notes: string | null;
  update_note: string | null;
  assigned_by_name: string | null;
  assigned_at: string | null;
  started_at: string | null;
  done_at: string | null;
  done_by_name: string | null;
};

export async function listTasks(filter: {
  officeId: string;
  branchId?: string | null;
  staffId?: string | null;
  status?: "open" | "done" | "all";
  department?: string | null;
  limit?: number;
}): Promise<GeneralTask[]> {
  await ensureStaffHrTables();
  const status = filter.status || "open";
  return rowsOf<GeneralTask>(
    await db.execute(sql`
      SELECT id, branch_id, entity_type, entity_id, entity_label, task, title, department, due_date::text AS due_date,
        priority, staff_type, staff_id, staff_name, status, notes, update_note, assigned_by_name,
        assigned_at, started_at, done_at, done_by_name
      FROM staff_tasks
      WHERE office_id = ${filter.officeId}
        ${filter.branchId ? sql`AND (branch_id = ${filter.branchId} OR branch_id IS NULL)` : sql``}
        ${filter.staffId ? sql`AND staff_id = ${filter.staffId}` : sql``}
        ${filter.department ? sql`AND department = ${filter.department}` : sql``}
        ${status === "open" ? sql`AND status IN ('assigned', 'in_progress')` : status === "done" ? sql`AND status = 'done'` : sql``}
      ORDER BY
        CASE WHEN status IN ('assigned','in_progress') THEN 0 ELSE 1 END,
        due_date NULLS LAST,
        CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
        assigned_at DESC
      LIMIT ${Math.min(Math.max(filter.limit || 200, 1), 500)}
    `),
  );
}

export async function createGeneralTask(input: {
  officeId: string;
  branchId: string | null;
  title: string;
  department: string | null;
  dueDate: string | null;
  priority: string;
  notes: string | null;
  staff: { type: string; id: string; name: string } | null;
  assignedByName: string;
}) {
  await ensureStaffHrTables();
  const row = rowsOf<GeneralTask>(
    await db.execute(sql`
      INSERT INTO staff_tasks (office_id, branch_id, entity_type, entity_id, entity_label, task, title, department, due_date,
        priority, staff_type, staff_id, staff_name, notes, assigned_by_name)
      VALUES (${input.officeId}, ${input.branchId}, 'general', 'general', ${input.title.slice(0, 120)}, 'general',
        ${input.title}, ${input.department}, ${input.dueDate}::date, ${input.priority},
        ${input.staff?.type || "staff"}, ${input.staff?.id || null}, ${input.staff?.name || null}, ${input.notes}, ${input.assignedByName})
      RETURNING id
    `),
  )[0];
  return row;
}

export async function setTaskProgress(
  id: string,
  status: "assigned" | "in_progress" | "done" | "cancelled",
  by: { id: string | null; name: string },
  note?: string | null,
) {
  await ensureStaffHrTables();
  await db.execute(sql`
    UPDATE staff_tasks SET
      status = ${status}::varchar,
      started_at = CASE WHEN ${status}::text = 'in_progress' AND started_at IS NULL THEN now() ELSE started_at END,
      done_at = CASE WHEN ${status}::text = 'done' THEN now() ELSE NULL END,
      done_by_id = CASE WHEN ${status}::text = 'done' THEN ${by.id}::varchar ELSE NULL END,
      done_by_name = CASE WHEN ${status}::text = 'done' THEN ${by.name}::varchar ELSE NULL END,
      update_note = COALESCE(${note ?? null}::text, update_note)
    WHERE id = ${id}
  `);
}

/* ------------------------------ Attendance -------------------------------- */

export async function clock(actor: Actor, kind: "in" | "out", note?: string | null) {
  await ensureStaffHrTables();
  if (kind === "in") {
    await db.execute(sql`
      INSERT INTO staff_attendance (actor_type, actor_id, day, office_id, branch_id, actor_name, check_in, check_in_note)
      VALUES (${actor.type}, ${actor.id}, (now() AT TIME ZONE ${TIME_ZONE})::date, ${actor.officeId}, ${actor.branchId},
        ${actor.name.slice(0, 160)}, now(), ${note || null})
      ON CONFLICT (actor_type, actor_id, day) DO UPDATE SET
        check_in = COALESCE(staff_attendance.check_in, now()),
        check_out = NULL,
        check_in_note = COALESCE(staff_attendance.check_in_note, EXCLUDED.check_in_note),
        updated_at = now()
    `);
  } else {
    await db.execute(sql`
      INSERT INTO staff_attendance (actor_type, actor_id, day, office_id, branch_id, actor_name, check_in, check_out, check_out_note)
      VALUES (${actor.type}, ${actor.id}, (now() AT TIME ZONE ${TIME_ZONE})::date, ${actor.officeId}, ${actor.branchId},
        ${actor.name.slice(0, 160)}, now(), now(), ${note || null})
      ON CONFLICT (actor_type, actor_id, day) DO UPDATE SET
        check_out = now(), check_out_note = EXCLUDED.check_out_note, updated_at = now()
    `);
  }
}

export type AttendanceDay = {
  date: string;
  status: "present" | "working" | "leave" | "half_day_leave" | "absent" | "week_off" | "upcoming";
  checkIn: string | null;
  checkOut: string | null;
  source: "button" | "app" | null;
  activeMinutes: number;
  leaveType?: string | null;
};

function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

/** One row per calendar day in [from, to] (YYYY-MM-DD, IST). Sunday = week off unless they worked. */
export async function attendanceFor(actorType: string, actorId: string, from: string, to: string): Promise<AttendanceDay[]> {
  await ensureStaffHrTables();
  const [att, pres, leaves] = await Promise.all([
    db.execute(sql`
      SELECT day::text AS day, check_in, check_out FROM staff_attendance
      WHERE actor_type = ${actorType} AND actor_id = ${actorId} AND day BETWEEN ${from}::date AND ${to}::date
    `),
    db.execute(sql`
      SELECT day::text AS day, first_seen, last_seen, active_minutes FROM staff_presence
      WHERE actor_type = ${actorType} AND actor_id = ${actorId} AND day BETWEEN ${from}::date AND ${to}::date
    `),
    db.execute(sql`
      SELECT from_date::text AS from_date, to_date::text AS to_date, leave_type, half_day FROM staff_leave_requests
      WHERE actor_type = ${actorType} AND actor_id = ${actorId} AND status = 'approved'
        AND to_date >= ${from}::date AND from_date <= ${to}::date
    `),
  ]);
  const attBy = new Map(rowsOf<{ day: string; check_in: string | null; check_out: string | null }>(att).map((r) => [r.day, r]));
  const presBy = new Map(
    rowsOf<{ day: string; first_seen: string; last_seen: string; active_minutes: number }>(pres).map((r) => [r.day, r]),
  );
  const leaveRows = rowsOf<{ from_date: string; to_date: string; leave_type: string; half_day: boolean }>(leaves);
  const today = dayKey(new Date());

  return eachDay(from, to).map((date) => {
    const a = attBy.get(date);
    const p = presBy.get(date);
    const leave = leaveRows.find((l) => l.from_date <= date && l.to_date >= date);
    const checkIn = iso(a?.check_in) || iso(p?.first_seen);
    const checkOut = iso(a?.check_out) || (date < today ? iso(p?.last_seen) : null);
    const worked = Boolean(checkIn);
    const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
    let status: AttendanceDay["status"];
    if (leave && !leave.half_day) status = "leave";
    else if (leave && leave.half_day) status = "half_day_leave";
    else if (worked) status = date === today && !a?.check_out ? "working" : "present";
    else if (date > today) status = "upcoming";
    else if (sunday) status = "week_off";
    else if (date === today) status = "upcoming";
    else status = "absent";
    return {
      date,
      status,
      checkIn,
      checkOut,
      source: a?.check_in ? "button" : p ? "app" : null,
      activeMinutes: Number(p?.active_minutes) || 0,
      leaveType: leave?.leave_type || null,
    };
  });
}

export function summarizeAttendance(days: AttendanceDay[]) {
  const count = (s: AttendanceDay["status"]) => days.filter((d) => d.status === s).length;
  return {
    present: count("present") + count("working"),
    leave: count("leave") + count("half_day_leave") * 0.5,
    absent: count("absent"),
    weekOff: count("week_off"),
  };
}

/* --------------------------------- Leave ---------------------------------- */

export type LeaveRequest = {
  id: string;
  branch_id: string | null;
  actor_type: string;
  actor_id: string;
  actor_name: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  half_day: boolean;
  reason: string | null;
  status: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
};

const LEAVE_COLUMNS = sql`id, branch_id, actor_type, actor_id, actor_name, leave_type, from_date::text AS from_date,
  to_date::text AS to_date, half_day, reason, status, reviewed_by_name, reviewed_at, review_note, created_at`;

export async function requestLeave(actor: Actor, input: { leaveType: string; fromDate: string; toDate: string; halfDay: boolean; reason: string | null }) {
  await ensureStaffHrTables();
  if (input.toDate < input.fromDate) throw Object.assign(new Error("The end date is before the start date."), { status: 400 });
  const overlap = rowsOf(
    await db.execute(sql`
      SELECT 1 FROM staff_leave_requests
      WHERE actor_type = ${actor.type} AND actor_id = ${actor.id} AND status IN ('pending','approved')
        AND to_date >= ${input.fromDate}::date AND from_date <= ${input.toDate}::date LIMIT 1
    `),
  );
  if (overlap.length) throw Object.assign(new Error("You already have leave requested for some of these days."), { status: 400 });
  return rowsOf<LeaveRequest>(
    await db.execute(sql`
      INSERT INTO staff_leave_requests (office_id, branch_id, actor_type, actor_id, actor_name, leave_type, from_date, to_date, half_day, reason)
      VALUES (${actor.officeId}, ${actor.branchId}, ${actor.type}, ${actor.id}, ${actor.name.slice(0, 160)}, ${input.leaveType},
        ${input.fromDate}::date, ${input.toDate}::date, ${input.halfDay}, ${input.reason})
      RETURNING ${LEAVE_COLUMNS}
    `),
  )[0];
}

export async function listLeave(filter: {
  officeId: string;
  branchId?: string | null;
  actorType?: string;
  actorId?: string;
  status?: string | null;
  limit?: number;
}) {
  await ensureStaffHrTables();
  return rowsOf<LeaveRequest>(
    await db.execute(sql`
      SELECT ${LEAVE_COLUMNS} FROM staff_leave_requests
      WHERE office_id = ${filter.officeId}
        ${filter.branchId ? sql`AND (branch_id = ${filter.branchId} OR branch_id IS NULL)` : sql``}
        ${filter.actorId ? sql`AND actor_type = ${filter.actorType || "staff"} AND actor_id = ${filter.actorId}` : sql``}
        ${filter.status ? sql`AND status = ${filter.status}` : sql``}
      ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, from_date DESC
      LIMIT ${Math.min(Math.max(filter.limit || 100, 1), 500)}
    `),
  );
}

export async function getLeave(officeId: string, id: string) {
  await ensureStaffHrTables();
  return rowsOf<LeaveRequest>(
    await db.execute(sql`SELECT ${LEAVE_COLUMNS} FROM staff_leave_requests WHERE id = ${id} AND office_id = ${officeId}`),
  )[0];
}

export async function setLeaveStatus(id: string, status: "approved" | "rejected" | "cancelled", byName: string, note?: string | null) {
  await ensureStaffHrTables();
  return rowsOf<LeaveRequest>(
    await db.execute(sql`
      UPDATE staff_leave_requests SET status = ${status}, reviewed_by_name = ${byName}, reviewed_at = now(),
        review_note = ${note || null}
      WHERE id = ${id}
      RETURNING ${LEAVE_COLUMNS}
    `),
  )[0];
}

export function leaveDays(l: Pick<LeaveRequest, "from_date" | "to_date" | "half_day">) {
  if (l.half_day) return 0.5;
  return eachDay(l.from_date, l.to_date).length;
}
