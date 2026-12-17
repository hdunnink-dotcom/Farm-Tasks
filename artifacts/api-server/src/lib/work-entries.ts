import { and, eq, inArray } from "drizzle-orm";
import { db, farmWorkEntries } from "@workspace/db";

export type WorkedHoursRecord = { memberId: string; memberName: string; date: string; hours: number };

export const MAX_HOURS_A_DAY = 16;
/** How far back a person may still record hours. */
export const HOURS_DAYS_BACK = 14;

function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Checks hours sent from a phone. Gives whole minutes, or the reason it was refused. */
export function checkHours(input: { date: string; hours: number }, today: string): { minutes: number } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || shiftDate(input.date, 0) !== input.date) {
    return { error: "Give the day as a date." };
  }
  if (input.date > today) return { error: "Hours can't be recorded for a day still to come." };
  if (input.date < shiftDate(today, -HOURS_DAYS_BACK)) return { error: `Hours can only be recorded for the last ${HOURS_DAYS_BACK} days.` };
  const quarters = input.hours * 4;
  if (!Number.isFinite(input.hours) || input.hours < 0 || input.hours > MAX_HOURS_A_DAY || Math.abs(quarters - Math.round(quarters)) > 1e-9) {
    return { error: `Hours must be 0 to ${MAX_HOURS_A_DAY} in quarter hours.` };
  }
  return { minutes: Math.round(quarters) * 15 };
}

export function workEntryId(memberId: string, taskId: string, date: string): string {
  return `${memberId}|${taskId}|${date}`;
}

/** One entry a person, job and day: saving again replaces it. */
export async function saveWorkEntry(entry: {
  memberId: string; memberName: string; taskId: string; taskTitle: string; date: string; minutes: number; note: string; updatedById: string;
}): Promise<void> {
  const id = workEntryId(entry.memberId, entry.taskId, entry.date);
  const values = {
    id, memberId: entry.memberId, memberName: entry.memberName, taskId: entry.taskId, taskTitle: entry.taskTitle,
    workDate: entry.date, minutes: entry.minutes, note: entry.note, updatedById: entry.updatedById, updatedAt: new Date(),
  };
  await db.insert(farmWorkEntries).values(values).onConflictDoUpdate({
    target: farmWorkEntries.id,
    set: { memberName: values.memberName, taskTitle: values.taskTitle, minutes: values.minutes, note: values.note, updatedById: values.updatedById, updatedAt: values.updatedAt },
  });
}

export async function deleteWorkEntry(memberId: string, taskId: string, date: string): Promise<void> {
  await db.delete(farmWorkEntries).where(and(eq(farmWorkEntries.id, workEntryId(memberId, taskId, date))));
}

/** Hours recorded on each of the given jobs, by job id. */
export async function listWorkedHours(taskIds: string[]): Promise<Map<string, WorkedHoursRecord[]>> {
  const byTask = new Map<string, WorkedHoursRecord[]>();
  if (!taskIds.length) return byTask;
  const rows = await db.select().from(farmWorkEntries).where(inArray(farmWorkEntries.taskId, taskIds));
  for (const row of rows) {
    const list = byTask.get(row.taskId) ?? [];
    list.push({ memberId: row.memberId, memberName: row.memberName, date: row.workDate, hours: row.minutes / 60 });
    byTask.set(row.taskId, list);
  }
  for (const list of byTask.values()) list.sort((a, b) => a.date.localeCompare(b.date) || a.memberName.localeCompare(b.memberName));
  return byTask;
}
