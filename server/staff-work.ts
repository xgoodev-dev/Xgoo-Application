/**
 * Staff work tracking: who is responsible for what, and how much each person did.
 *
 *  - Enquiries: booking_requests.assigned_staff_id (one owner per enquiry).
 *  - Shipments: staff_tasks rows (packing, handling, …) — several per shipment, each
 *    assigned to someone and marked done by whoever finished it.
 *  - Presence: the Hub app pings every few minutes while a person is signed in, so we
 *    know their first sign-in, last seen (sign-off) and active minutes per day.
 *  - Pickup partners: kilometres and duty time come from pickup_partner_shifts.
 *
 * Everything people change is also in hub_activity_log (server/hub-staff.ts).
 */
import { sql } from "drizzle-orm";
import { db } from "./db";

export const TIME_ZONE = "Asia/Kolkata";
export const STAFF_TASK_TYPES = {
  packing: "Packing",
  handling: "Handling / processing",
  pickup: "Pickup",
  dispatch: "Dispatch / handover",
  follow_up: "Customer follow-up",
} as const;
export type StaffTaskType = keyof typeof STAFF_TASK_TYPES;

let ready: Promise<void> | null = null;

export function ensureStaffWorkTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`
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
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_staff_tasks_entity ON staff_tasks (entity_type, entity_id)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_staff_tasks_staff ON staff_tasks (staff_id, status)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_staff_tasks_done_by ON staff_tasks (done_by_id, done_at)`);
      await db.execute(sql`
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
        )
      `);
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

export function rowsOf<T>(result: unknown): T[] {
  const r = result as { rows?: T[] } | T[];
  return Array.isArray(r) ? r : r.rows || [];
}

const MAX_SHIFT_MINUTES = 14 * 60;

/** Gaps longer than this between pings count as a break, not work. */
const MAX_GAP_MINUTES = 7;

export async function recordPresence(actor: {
  type: string;
  id: string;
  name: string;
  officeId: string;
  branchId: string | null;
}) {
  await ensureStaffWorkTables();
  await db.execute(sql`
    INSERT INTO staff_presence (actor_type, actor_id, day, office_id, branch_id, actor_name, first_seen, last_seen, active_minutes)
    VALUES (
      ${actor.type}, ${actor.id}, (now() AT TIME ZONE ${TIME_ZONE})::date,
      ${actor.officeId}, ${actor.branchId}, ${actor.name.slice(0, 160)}, now(), now(), 0
    )
    ON CONFLICT (actor_type, actor_id, day) DO UPDATE SET
      active_minutes = staff_presence.active_minutes + CASE
        WHEN now() - staff_presence.last_seen <= make_interval(mins => ${MAX_GAP_MINUTES})
          THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - staff_presence.last_seen)) / 60))::int
        ELSE 0 END,
      last_seen = now(),
      actor_name = EXCLUDED.actor_name
  `);
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export type StaffTask = {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_label: string | null;
  task: string;
  staff_type: string;
  staff_id: string | null;
  staff_name: string | null;
  status: string;
  notes: string | null;
  assigned_by_name: string | null;
  assigned_at: string | null;
  done_at: string | null;
  done_by_id: string | null;
  done_by_name: string | null;
};

export async function listTasksForEntity(officeId: string, entityType: string, entityId: string) {
  await ensureStaffWorkTables();
  return rowsOf<StaffTask>(
    await db.execute(sql`
      SELECT * FROM staff_tasks
      WHERE office_id = ${officeId} AND entity_type = ${entityType} AND entity_id = ${entityId}
      ORDER BY created_at ASC
    `),
  );
}

export async function createTask(input: {
  officeId: string;
  branchId: string | null;
  entityType: string;
  entityId: string;
  entityLabel: string | null;
  task: StaffTaskType;
  staffType: string;
  staffId: string | null;
  staffName: string | null;
  notes?: string | null;
  assignedByName: string;
}) {
  await ensureStaffWorkTables();
  const result = await db.execute(sql`
    INSERT INTO staff_tasks (office_id, branch_id, entity_type, entity_id, entity_label, task, staff_type, staff_id, staff_name, notes, assigned_by_name)
    VALUES (${input.officeId}, ${input.branchId}, ${input.entityType}, ${input.entityId}, ${input.entityLabel},
      ${input.task}, ${input.staffType}, ${input.staffId}, ${input.staffName}, ${input.notes || null}, ${input.assignedByName})
    RETURNING *
  `);
  return rowsOf<StaffTask>(result)[0];
}

export async function getTask(officeId: string, id: string) {
  await ensureStaffWorkTables();
  return rowsOf<StaffTask & { office_id: string; branch_id: string | null }>(
    await db.execute(sql`SELECT * FROM staff_tasks WHERE id = ${id} AND office_id = ${officeId}`),
  )[0];
}

export async function updateTask(
  id: string,
  patch: {
    status?: "assigned" | "done";
    doneBy?: { id: string | null; name: string } | null;
    staff?: { type: string; id: string | null; name: string | null };
  },
) {
  await ensureStaffWorkTables();
  if (patch.staff) {
    await db.execute(sql`
      UPDATE staff_tasks SET staff_type = ${patch.staff.type}, staff_id = ${patch.staff.id}, staff_name = ${patch.staff.name},
        assigned_at = now()
      WHERE id = ${id}
    `);
  }
  if (patch.status === "done") {
    await db.execute(sql`
      UPDATE staff_tasks SET status = 'done', done_at = now(),
        done_by_id = ${patch.doneBy?.id || null}, done_by_name = ${patch.doneBy?.name || null}
      WHERE id = ${id}
    `);
  } else if (patch.status === "assigned") {
    await db.execute(sql`
      UPDATE staff_tasks SET status = 'assigned', done_at = NULL, done_by_id = NULL, done_by_name = NULL WHERE id = ${id}
    `);
  }
  return rowsOf<StaffTask>(await db.execute(sql`SELECT * FROM staff_tasks WHERE id = ${id}`))[0];
}

export async function deleteTask(id: string) {
  await ensureStaffWorkTables();
  await db.execute(sql`DELETE FROM staff_tasks WHERE id = ${id}`);
}

/* ------------------------------------------------------------------ */
/* Performance                                                         */
/* ------------------------------------------------------------------ */

export type DayRow = {
  date: string;
  firstIn: string | null;
  lastOut: string | null;
  workMinutes: number;
  actions: number;
  enquiriesUpdated: number;
  confirmationsSent: number;
  shipmentsCreated: number;
  statusChanges: number;
  tasksDone: number;
  packed: number;
  pickupsCompleted: number;
  km: number;
  dutyMinutes: number;
};

export type PerformanceReport = {
  actorType: string;
  actorId: string;
  from: string;
  to: string;
  days: DayRow[];
  totals: Omit<DayRow, "date" | "firstIn" | "lastOut"> & { daysWorked: number };
  enquiries: { assigned: number; open: number; confirmed: number; converted: number; rejected: number };
  openTasks: StaffTask[];
  recentTasks: StaffTask[];
};

export function dayKey(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function emptyDay(date: string): DayRow {
  return {
    date,
    firstIn: null,
    lastOut: null,
    workMinutes: 0,
    actions: 0,
    enquiriesUpdated: 0,
    confirmationsSent: 0,
    shipmentsCreated: 0,
    statusChanges: 0,
    tasksDone: 0,
    packed: 0,
    pickupsCompleted: 0,
    km: 0,
    dutyMinutes: 0,
  };
}

const minIso = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);
const maxIso = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

export async function staffPerformance(input: {
  officeId: string;
  actorType: string;
  actorId: string;
  from: Date;
  to: Date;
}): Promise<PerformanceReport> {
  await ensureStaffWorkTables();
  const { officeId, actorType, actorId, from, to } = input;
  const days = new Map<string, DayRow>();
  const day = (key: string) => {
    let row = days.get(key);
    if (!row) {
      row = emptyDay(key);
      days.set(key, row);
    }
    return row;
  };
  const enquiriesTouched = new Map<string, Set<string>>();

  // 1. Activity log
  const activity = rowsOf<{ action: string; entity_type: string | null; entity_id: string | null; created_at: string }>(
    await db.execute(sql`
      SELECT action, entity_type, entity_id, created_at FROM hub_activity_log
      WHERE office_id = ${officeId} AND actor_id = ${actorId} AND actor_type = ${actorType}
        AND created_at >= ${from.toISOString()} AND created_at < ${to.toISOString()}
    `).catch(() => ({ rows: [] })),
  );
  for (const a of activity) {
    const row = day(dayKey(a.created_at));
    const at = iso(a.created_at);
    row.actions += 1;
    row.firstIn = minIso(row.firstIn, at);
    row.lastOut = maxIso(row.lastOut, at);
    if (a.action === "shipment.create") row.shipmentsCreated += 1;
    if (a.action.endsWith(".status")) row.statusChanges += 1;
    if (a.action === "pickup_job.complete") row.pickupsCompleted += 1;
    if (a.action === "pickup_job.pack") row.packed += 1;
    if (a.action.includes("confirmation")) row.confirmationsSent += 1;
    if (a.entity_type === "booking_request" && a.entity_id) {
      const set = enquiriesTouched.get(row.date) || new Set<string>();
      set.add(a.entity_id);
      enquiriesTouched.set(row.date, set);
    }
  }
  enquiriesTouched.forEach((set, key) => {
    day(key).enquiriesUpdated = set.size;
  });

  // 2. Presence (sign-in / sign-off / active minutes)
  const presence = rowsOf<{ day: string; first_seen: string; last_seen: string; active_minutes: number }>(
    await db.execute(sql`
      SELECT day::text AS day, first_seen, last_seen, active_minutes FROM staff_presence
      WHERE actor_type = ${actorType} AND actor_id = ${actorId}
        AND day >= ${dayKey(from)}::date AND day <= ${dayKey(new Date(to.getTime() - 1))}::date
    `),
  );
  for (const p of presence) {
    const row = day(p.day);
    row.firstIn = minIso(row.firstIn, iso(p.first_seen));
    row.lastOut = maxIso(row.lastOut, iso(p.last_seen));
    row.workMinutes += Number(p.active_minutes) || 0;
  }

  // 3. Tasks finished by this person
  const done = rowsOf<{ task: string; done_at: string }>(
    await db.execute(sql`
      SELECT task, done_at FROM staff_tasks
      WHERE office_id = ${officeId} AND done_by_id = ${actorId}
        AND done_at >= ${from.toISOString()} AND done_at < ${to.toISOString()}
    `),
  );
  for (const t of done) {
    const row = day(dayKey(t.done_at));
    row.tasksDone += 1;
    if (t.task === "packing") row.packed += 1;
  }

  // 4. Pickup partner duty: kilometres and time on duty
  if (actorType === "pickup_partner") {
    const shifts = rowsOf<{ started_at: string; ended_at: string | null; distance_km: string; duration_minutes: number; last_fix_at: string | null }>(
      await db.execute(sql`
        SELECT started_at, ended_at, distance_km, duration_minutes, last_fix_at FROM pickup_partner_shifts
        WHERE partner_id = ${actorId} AND started_at >= ${from.toISOString()} AND started_at < ${to.toISOString()}
      `).catch(() => ({ rows: [] })),
    );
    for (const s of shifts) {
      const row = day(dayKey(s.started_at));
      row.km += Number(s.distance_km) || 0;
      const end = s.ended_at || s.last_fix_at;
      const minutes =
        Number(s.duration_minutes) ||
        (end ? Math.max(0, Math.round((new Date(end).getTime() - new Date(s.started_at).getTime()) / 60000)) : 0);
      // A shift left open (app closed without ending duty) must not count as days of work.
      row.dutyMinutes = Math.min(row.dutyMinutes + Math.min(minutes, MAX_SHIFT_MINUTES), 24 * 60);
      row.firstIn = minIso(row.firstIn, iso(s.started_at));
      row.lastOut = maxIso(row.lastOut, iso(end));
    }
    days.forEach((row) => {
      if (!row.workMinutes) row.workMinutes = row.dutyMinutes;
    });
  }

  // Days with activity but no presence pings (e.g. before this feature): count first→last action.
  days.forEach((row) => {
    if (!row.workMinutes && row.firstIn && row.lastOut && row.actions > 1) {
      row.workMinutes = Math.round((new Date(row.lastOut).getTime() - new Date(row.firstIn).getTime()) / 60000);
    }
    row.km = Math.round(row.km * 10) / 10;
  });

  const list = Array.from(days.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
  const totals = list.reduce(
    (acc, r) => {
      acc.workMinutes += r.workMinutes;
      acc.actions += r.actions;
      acc.enquiriesUpdated += r.enquiriesUpdated;
      acc.confirmationsSent += r.confirmationsSent;
      acc.shipmentsCreated += r.shipmentsCreated;
      acc.statusChanges += r.statusChanges;
      acc.tasksDone += r.tasksDone;
      acc.packed += r.packed;
      acc.pickupsCompleted += r.pickupsCompleted;
      acc.km += r.km;
      acc.dutyMinutes += r.dutyMinutes;
      if (r.workMinutes > 0 || r.actions > 0 || r.tasksDone > 0 || r.firstIn) acc.daysWorked += 1;
      return acc;
    },
    { ...emptyDay(""), daysWorked: 0 } as PerformanceReport["totals"] & { date?: string; firstIn?: string | null; lastOut?: string | null },
  );
  delete (totals as any).date;
  delete (totals as any).firstIn;
  delete (totals as any).lastOut;
  totals.km = Math.round(totals.km * 10) / 10;

  // 5. Enquiries owned by this person (assigned in the period)
  const enq = rowsOf<{ status: string; confirmation_status: string | null }>(
    await db.execute(sql`
      SELECT status, confirmation_status FROM booking_requests
      WHERE office_id = ${officeId} AND assigned_staff_id = ${actorId}
        AND assigned_at >= ${from.toISOString()} AND assigned_at < ${to.toISOString()}
    `).catch(() => ({ rows: [] })),
  );
  const enquiries = {
    assigned: enq.length,
    open: enq.filter((e) => ["pending", "reviewed", "approved"].includes(e.status)).length,
    confirmed: enq.filter((e) => e.confirmation_status === "confirmed").length,
    converted: enq.filter((e) => e.status === "converted").length,
    rejected: enq.filter((e) => e.status === "rejected").length,
  };

  const openTasks = rowsOf<StaffTask>(
    await db.execute(sql`
      SELECT * FROM staff_tasks WHERE office_id = ${officeId} AND staff_id = ${actorId} AND status = 'assigned'
      ORDER BY assigned_at DESC LIMIT 50
    `),
  );
  const recentTasks = rowsOf<StaffTask>(
    await db.execute(sql`
      SELECT * FROM staff_tasks WHERE office_id = ${officeId} AND done_by_id = ${actorId}
        AND done_at >= ${from.toISOString()} AND done_at < ${to.toISOString()}
      ORDER BY done_at DESC LIMIT 50
    `),
  );

  return {
    actorType,
    actorId,
    from: from.toISOString(),
    to: to.toISOString(),
    days: list,
    totals,
    enquiries,
    openTasks,
    recentTasks,
  };
}

/** One summary row per person for the team view. */
export async function teamPerformance(input: {
  officeId: string;
  people: Array<{ actorType: string; actorId: string; name: string; role?: string | null }>;
  from: Date;
  to: Date;
}) {
  const out = [];
  for (const person of input.people) {
    const report = await staffPerformance({
      officeId: input.officeId,
      actorType: person.actorType,
      actorId: person.actorId,
      from: input.from,
      to: input.to,
    });
    const today = report.days.find((d) => d.date === dayKey(new Date()));
    out.push({
      ...person,
      totals: report.totals,
      enquiries: report.enquiries,
      openTasks: report.openTasks.length,
      todayIn: today?.firstIn || null,
      todayOut: today?.lastOut || null,
    });
  }
  return out;
}
