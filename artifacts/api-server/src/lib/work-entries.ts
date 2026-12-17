import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db, farmWorkEntries, farmWorkEntryEvents } from "@workspace/db";
import { aucklandDate } from "@workspace/planner-rules";

export type HoursFlags = { savedOn: string; changed: boolean; changedByName: string };
export type WorkedHoursRecord = { memberId: string; memberName: string; date: string; hours: number } & HoursFlags;
export type HoursEntryRecord = WorkedHoursRecord & { taskId: string; taskTitle: string; note: string; activity: string; category: string };

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** One id a work type and activity, so a second save on the same day replaces the first. */
export function otherHoursId(category: string, activity: string): string {
  return `other-${slug(category)}-${slug(activity)}`.slice(0, 80);
}

/** Hours not on a job have task ids starting "other-". */
export function isOtherHoursId(taskId: string): boolean {
  return taskId.startsWith("other-");
}
export type HoursAction = "added" | "changed" | "removed";
export type HoursEventRecord = {
  id: string; memberId: string; memberName: string; taskId: string; taskTitle: string; date: string;
  action: HoursAction; oldHours: number | null; newHours: number | null; byId: string; byName: string; at: string;
};

export const MAX_HOURS_A_DAY = 16;
/** How far back a person may still record hours. Harnold may correct any day. */
export const HOURS_DAYS_BACK = 14;

function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Checks hours sent from a phone. Gives whole minutes, or the reason it was refused. */
export function checkHours(input: { date: string; hours: number }, today: string, options: { anyDay?: boolean } = {}): { minutes: number } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || shiftDate(input.date, 0) !== input.date) {
    return { error: "Give the day as a date." };
  }
  if (input.date > today) return { error: "Hours can't be recorded for a day still to come." };
  if (!options.anyDay && input.date < shiftDate(today, -HOURS_DAYS_BACK)) return { error: `Hours can only be recorded for the last ${HOURS_DAYS_BACK} days.` };
  const quarters = input.hours * 4;
  if (!Number.isFinite(input.hours) || input.hours < 0 || input.hours > MAX_HOURS_A_DAY || Math.abs(quarters - Math.round(quarters)) > 1e-9) {
    return { error: `Hours must be 0 to ${MAX_HOURS_A_DAY} in quarter hours.` };
  }
  return { minutes: Math.round(quarters) * 15 };
}

export function workEntryId(memberId: string, taskId: string, date: string): string {
  return `${memberId}|${taskId}|${date}`;
}

/** What a save does to an entry: added, changed, removed, or nothing worth logging. */
export function hoursAction(oldMinutes: number | null, newMinutes: number): HoursAction | null {
  if (oldMinutes === null) return newMinutes > 0 ? "added" : null;
  if (newMinutes === 0) return "removed";
  return newMinutes === oldMinutes ? null : "changed";
}

/** The day an entry was last saved (Auckland), whether it was saved again, and by whom if not the worker. */
export function entryFlags(row: { memberId: string; createdAt: Date; updatedAt: Date; updatedById: string; updatedByName: string }): HoursFlags {
  return {
    savedOn: aucklandDate(row.updatedAt),
    changed: row.updatedAt.getTime() > row.createdAt.getTime(),
    changedByName: row.updatedById && row.updatedById !== row.memberId ? row.updatedByName : "",
  };
}

export function toHoursEvent(row: typeof farmWorkEntryEvents.$inferSelect): HoursEventRecord {
  return {
    id: row.id, memberId: row.memberId, memberName: row.memberName, taskId: row.taskId, taskTitle: row.taskTitle, date: row.workDate,
    action: row.action as HoursAction,
    oldHours: row.oldMinutes === null ? null : row.oldMinutes / 60,
    newHours: row.newMinutes === null ? null : row.newMinutes / 60,
    byId: row.byId, byName: row.byName, at: row.at.toISOString(),
  };
}

function toEntry(row: typeof farmWorkEntries.$inferSelect): HoursEntryRecord {
  return {
    memberId: row.memberId, memberName: row.memberName, taskId: row.taskId, taskTitle: row.taskTitle,
    date: row.workDate, hours: row.minutes / 60, note: row.note, activity: row.activity, category: row.category, ...entryFlags(row),
  };
}

/**
 * Saves a person's hours on a job and day (0 removes them), and logs the change
 * with who made it. One entry a person, job and day: saving again replaces it.
 */
export async function recordHours(input: {
  memberId: string; memberName: string; taskId: string; taskTitle: string; date: string; minutes: number; note: string;
  byId: string; byName: string;
  /** Kept as saved when not given. */
  activity?: string;
  /** Kept as saved when not given. */
  category?: string;
}): Promise<HoursEntryRecord | null> {
  const id = workEntryId(input.memberId, input.taskId, input.date);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(farmWorkEntries).where(eq(farmWorkEntries.id, id));
    const action = hoursAction(existing ? existing.minutes : null, input.minutes);
    const now = new Date();
    let saved: typeof farmWorkEntries.$inferSelect | null = existing ?? null;
    if (input.minutes === 0) {
      if (existing) await tx.delete(farmWorkEntries).where(eq(farmWorkEntries.id, id));
      saved = null;
    } else if (!existing) {
      [saved] = await tx.insert(farmWorkEntries).values({
        id, memberId: input.memberId, memberName: input.memberName, taskId: input.taskId, taskTitle: input.taskTitle,
        workDate: input.date, minutes: input.minutes, note: input.note,
        activity: input.activity ?? "", category: input.category ?? "",
        createdAt: now, updatedAt: now, updatedById: input.byId, updatedByName: input.byName,
      }).returning();
    } else if (action || existing.note !== input.note
      || (input.activity !== undefined && existing.activity !== input.activity)
      || (input.category !== undefined && existing.category !== input.category)) {
      [saved] = await tx.update(farmWorkEntries).set({
        memberName: input.memberName || existing.memberName, taskTitle: input.taskTitle || existing.taskTitle,
        minutes: input.minutes, note: input.note,
        activity: input.activity ?? existing.activity, category: input.category ?? existing.category, updatedAt: now, updatedById: input.byId, updatedByName: input.byName,
      }).where(eq(farmWorkEntries.id, id)).returning();
    }
    if (action) {
      await tx.insert(farmWorkEntryEvents).values({
        id: randomUUID(), entryId: id, memberId: input.memberId, memberName: input.memberName || existing?.memberName || "",
        taskId: input.taskId, taskTitle: input.taskTitle || existing?.taskTitle || "", workDate: input.date, action,
        oldMinutes: existing ? existing.minutes : null, newMinutes: input.minutes === 0 ? null : input.minutes,
        byId: input.byId, byName: input.byName, at: now,
      });
    }
    return saved ? toEntry(saved) : null;
  });
}

/** The reply after a save: the entry, or hours 0 when it was removed. */
export function workedHoursReply(saved: HoursEntryRecord | null, memberId: string, memberName: string, date: string): WorkedHoursRecord {
  if (!saved) return { memberId, memberName, date, hours: 0, savedOn: aucklandDate(new Date()), changed: false, changedByName: "" };
  const { taskId: _taskId, taskTitle: _taskTitle, note: _note, activity: _activity, category: _category, ...reply } = saved;
  return reply;
}

/** Hours recorded on each of the given jobs, by job id. */
export async function listWorkedHours(taskIds: string[]): Promise<Map<string, WorkedHoursRecord[]>> {
  const byTask = new Map<string, WorkedHoursRecord[]>();
  if (!taskIds.length) return byTask;
  const rows = await db.select().from(farmWorkEntries).where(inArray(farmWorkEntries.taskId, taskIds));
  for (const row of rows) {
    const list = byTask.get(row.taskId) ?? [];
    const { memberId, memberName, date, hours, savedOn, changed, changedByName } = toEntry(row);
    list.push({ memberId, memberName, date, hours, savedOn, changed, changedByName });
    byTask.set(row.taskId, list);
  }
  for (const list of byTask.values()) list.sort((a, b) => a.date.localeCompare(b.date) || a.memberName.localeCompare(b.memberName));
  return byTask;
}

/** Entries and their change history for days from..to, for one person or everyone. */
export async function listHoursPeriod(from: string, to: string, memberId?: string): Promise<{ entries: HoursEntryRecord[]; history: HoursEventRecord[] }> {
  const entryWhere = [gte(farmWorkEntries.workDate, from), lte(farmWorkEntries.workDate, to)];
  const eventWhere = [gte(farmWorkEntryEvents.workDate, from), lte(farmWorkEntryEvents.workDate, to)];
  if (memberId) {
    entryWhere.push(eq(farmWorkEntries.memberId, memberId));
    eventWhere.push(eq(farmWorkEntryEvents.memberId, memberId));
  }
  const [rows, events] = await Promise.all([
    db.select().from(farmWorkEntries).where(and(...entryWhere)).orderBy(asc(farmWorkEntries.workDate), asc(farmWorkEntries.memberName)),
    db.select().from(farmWorkEntryEvents).where(and(...eventWhere)).orderBy(desc(farmWorkEntryEvents.at)),
  ]);
  return { entries: rows.map(toEntry), history: events.map(toHoursEvent) };
}

/** One saved entry, to find whose name to keep when Harnold corrects it. */
export async function findWorkEntry(memberId: string, taskId: string, date: string): Promise<HoursEntryRecord | null> {
  const [row] = await db.select().from(farmWorkEntries).where(eq(farmWorkEntries.id, workEntryId(memberId, taskId, date)));
  return row ? toEntry(row) : null;
}
