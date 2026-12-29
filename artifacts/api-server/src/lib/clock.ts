import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db, farmClockDays, farmClockEvents, farmJobTimes } from "@workspace/db";
import { aucklandDate, aucklandTime, spanText, type ClockTimes } from "@workspace/planner-rules";
import { assertMonthOpen } from "./month-lock";
import { submitDayIn, workDayId } from "./work-days";
import { otherHoursId, otherHoursTitle, writeHours, type Tx } from "./work-entries";

export type ClockDayRecord = ClockTimes & { memberId: string; memberName: string; date: string; /** Blank when the person changed it last. */ changedByName: string };
export type JobTimeRecord = { memberId: string; date: string; taskId: string; taskTitle: string; start: string; finish: string | null };

type Row = typeof farmClockDays.$inferSelect;
const timesOf = (row: Row): ClockTimes => ({ start: row.startTime, finish: row.finishTime, breakMinutes: row.breakMinutes });
const toDay = (row: Row): ClockDayRecord => ({
  memberId: row.memberId, memberName: row.memberName, date: row.workDate, ...timesOf(row),
  changedByName: row.updatedById && row.updatedById !== row.memberId ? row.updatedByName : "",
});

export type ClockSave = ClockTimes & {
  memberId: string; memberName: string; date: string; byId: string; byName: string;
  /** The start is the moment of a tap on Clock in, so it never replaces one. */
  tap?: boolean;
  /** Hours on jobs that day; 0 removes them. */
  jobs?: Array<{ taskId: string; taskTitle: string; category: string; minutes: number }>;
  other?: Array<{ category: string; activity: string; minutes: number; note?: string }>;
  /** The day's total the person saw. */
  submitHours?: number;
};

/** Saves the start, finish and break, and logs the change. A blank start takes the day off the clock. */
async function writeClock(tx: Tx, input: ClockSave): Promise<Row | null> {
  const id = workDayId(input.memberId, input.date);
  const [existing] = await tx.select().from(farmClockDays).where(eq(farmClockDays.id, id)).for("update");
  if (existing && input.tap) return existing;
  const before = existing ? spanText(timesOf(existing)) : "";
  const after = input.start ? spanText(input) : "";
  if (existing && before === after) return existing;
  let saved: Row | null = null;
  if (after) {
    const values = {
      startTime: input.start, finishTime: input.finish, breakMinutes: input.finish ? input.breakMinutes : 0,
      updatedAt: new Date(), updatedById: input.byId, updatedByName: input.byName,
    };
    [saved = null] = await tx.insert(farmClockDays).values({ id, memberId: input.memberId, memberName: input.memberName, workDate: input.date, ...values })
      .onConflictDoUpdate({ target: farmClockDays.id, set: values }).returning();
  } else if (existing) await tx.delete(farmClockDays).where(eq(farmClockDays.id, id));
  if (before !== after) {
    await tx.insert(farmClockEvents).values({
      id: randomUUID(), memberId: input.memberId, memberName: input.memberName, workDate: input.date, oldText: before, newText: after, byId: input.byId, byName: input.byName,
    });
  }
  return saved;
}

/** Clocks a person in or out, with the day's hours and submitting it when they are sent along: all of it or none. */
export async function saveClock(input: ClockSave): Promise<{ saved: ClockDayRecord | null; submitted: boolean }> {
  return db.transaction(async (tx) => {
    await assertMonthOpen(tx, input.date);
    const saved = await writeClock(tx, input);
    const person = { memberId: input.memberId, memberName: input.memberName, date: input.date, byId: input.byId, byName: input.byName };
    for (const { taskId, taskTitle, category, minutes } of input.jobs ?? []) await writeHours(tx, { ...person, taskId, taskTitle, category, minutes });
    for (const { category, activity, minutes, note } of input.other ?? []) {
      await writeHours(tx, { ...person, taskId: otherHoursId(category, activity), taskTitle: otherHoursTitle(category, activity), category, activity, minutes, note });
    }
    const day = input.submitHours === undefined ? null : await submitDayIn(tx, { ...person, hours: input.submitHours });
    return { saved: saved && toDay(saved), submitted: day !== null };
  });
}

/** Days on the clock in a period, for one person or everyone. */
export async function listClock(from: string, to: string, memberId?: string): Promise<ClockDayRecord[]> {
  const where = [gte(farmClockDays.workDate, from), lte(farmClockDays.workDate, to)];
  if (memberId) where.push(eq(farmClockDays.memberId, memberId));
  return (await db.select().from(farmClockDays).where(and(...where)).orderBy(asc(farmClockDays.workDate), asc(farmClockDays.memberName))).map(toDay);
}

/** Time on each job in a period. One left on past midnight has no finish. */
export async function listJobTimes(from: string, to: string, memberId?: string): Promise<JobTimeRecord[]> {
  const where = [gte(farmJobTimes.workDate, from), lte(farmJobTimes.workDate, to)];
  if (memberId) where.push(eq(farmJobTimes.memberId, memberId));
  const rows = await db.select().from(farmJobTimes).where(and(...where)).orderBy(asc(farmJobTimes.startedAt));
  return rows.map((row) => ({
    memberId: row.memberId, date: row.workDate, taskId: row.taskId, taskTitle: row.taskTitle, start: aucklandTime(row.startedAt),
    finish: row.endedAt && aucklandDate(row.endedAt) === row.workDate ? aucklandTime(row.endedAt) : null,
  }));
}
