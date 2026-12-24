import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db, farmLeaveDays, farmMembers, farmMonths, farmPaySettings, farmWorkEntries, type FarmMonth, type MonthSent } from "@workspace/db";
import { dayOfWeek, leaveKind, publicHoliday } from "@workspace/planner-rules";
import { sheetId } from "./budget-rows";
import { listSheetTasks } from "./farm-sheet";
import { datesFrom, monthDates, type MonthEntry } from "./month-check";
import { approvedMonths, assertMonthOpen, lockMonth } from "./month-lock";
import { isOtherHoursId, listHoursPeriod, type HoursEntryRecord, type HoursEventRecord } from "./work-entries";

export type JobDetails = Map<string, { category: string; workType: string; location: string }>;

/** Each job's category, type of work and block. */
export async function jobDetails(): Promise<JobDetails> {
  return new Map((await listSheetTasks()).map((task) => [task.id, { category: task.group ?? "", workType: task.workType ?? "", location: (task.location ?? "").trim() }]));
}

/** Hours follow their job until the month is approved; then what was saved with them counts. */
export function resolveEntry(entry: HoursEntryRecord, jobs: JobDetails, approved: Set<string>): MonthEntry {
  if (isOtherHoursId(entry.taskId)) return { ...entry, location: "" };
  const job = jobs.get(entry.taskId);
  const location = job?.location ?? "";
  if (approved.has(entry.date.slice(0, 7))) return { ...entry, location };
  return { ...entry, category: job?.category || entry.category, activity: entry.activity || job?.workType || "", location };
}

export async function monthEntries(from: string, to: string): Promise<{ entries: MonthEntry[]; history: HoursEventRecord[] }> {
  const [period, jobs, approved] = await Promise.all([listHoursPeriod(from, to), jobDetails(), approvedMonths(from, to)]);
  return { entries: period.entries.map((entry) => resolveEntry(entry, jobs, approved)), history: period.history };
}

export async function getMonth(month: string): Promise<FarmMonth | null> {
  const [row] = await db.select().from(farmMonths).where(eq(farmMonths.month, month));
  return row ?? null;
}

/** Approved months from one to another, in order. */
export async function listApprovedMonths(from: string, to: string): Promise<string[]> {
  return [...await approvedMonths(from, to)].sort();
}

/** Fixes a month: each hour keeps the category and type of work it has now. */
export async function approveMonth(month: string, byName: string): Promise<void> {
  const range = monthDates(month)!;
  const jobs = await jobDetails();
  await db.transaction(async (tx) => {
    await lockMonth(tx, month);
    const [existing] = await tx.select().from(farmMonths).where(eq(farmMonths.month, month));
    if (existing?.approvedAt) return;
    const rows = await tx.select().from(farmWorkEntries).where(and(gte(farmWorkEntries.workDate, range.from), lte(farmWorkEntries.workDate, range.to)));
    for (const row of rows) {
      if (isOtherHoursId(row.taskId)) continue;
      const job = jobs.get(row.taskId);
      const next = { category: job?.category || row.category, activity: row.activity || job?.workType || "" };
      if (next.category !== row.category || next.activity !== row.activity) await tx.update(farmWorkEntries).set(next).where(eq(farmWorkEntries.id, row.id));
    }
    const values = { approvedAt: new Date(), approvedByName: byName, sheetWrittenAt: null };
    await tx.insert(farmMonths).values({ month, ...values }).onConflictDoUpdate({ target: farmMonths.month, set: values });
  });
}

export async function reopenMonth(month: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockMonth(tx, month);
    await tx.update(farmMonths).set({ approvedAt: null, approvedByName: "", sheetWrittenAt: null }).where(eq(farmMonths.month, month));
  });
}

export async function markSheetWritten(month: string): Promise<void> {
  await db.update(farmMonths).set({ sheetWrittenAt: new Date() }).where(and(eq(farmMonths.month, month), isNotNull(farmMonths.approvedAt)));
}

const SENDING_TIMEOUT_MS = 10 * 60_000;

/** Takes the month for sending. False when another send is still going. */
export async function claimSending(month: string): Promise<boolean> {
  const rows = await db.update(farmMonths).set({ sendingAt: new Date() })
    .where(and(eq(farmMonths.month, month), isNotNull(farmMonths.approvedAt), or(isNull(farmMonths.sendingAt), lt(farmMonths.sendingAt, new Date(Date.now() - SENDING_TIMEOUT_MS)))))
    .returning();
  return rows.length > 0;
}

export async function releaseSending(month: string): Promise<void> {
  await db.update(farmMonths).set({ sendingAt: null }).where(eq(farmMonths.month, month));
}

export async function recordSent(month: string, sent: MonthSent): Promise<void> {
  await db.update(farmMonths).set({ sent: sql`${farmMonths.sent} || ${JSON.stringify([sent])}::jsonb` }).where(eq(farmMonths.month, month));
}

// Leave

export type LeaveDayRecord = { memberId: string; memberName: string; date: string; kind: string; hours: number; addedByName: string };

export async function listLeave(from: string, to: string, memberId?: string): Promise<LeaveDayRecord[]> {
  const where = [gte(farmLeaveDays.workDate, from), lte(farmLeaveDays.workDate, to)];
  if (memberId) where.push(eq(farmLeaveDays.memberId, memberId));
  const rows = await db.select().from(farmLeaveDays).where(and(...where)).orderBy(asc(farmLeaveDays.workDate), asc(farmLeaveDays.memberName));
  return rows.map((row) => ({ memberId: row.memberId, memberName: row.memberName, date: row.workDate, kind: row.kind, hours: row.minutes / 60, addedByName: row.addedByName }));
}

/** The days a period of leave falls on: work days, and public holidays only as a public holiday. One picked day always counts. */
export function leaveDates(from: string, to: string, kind: string, workDays: number[]): string[] {
  if (from === to) return [from];
  return datesFrom(from, to).filter((date) => {
    if (!kind) return true;
    if (!workDays.includes(dayOfWeek(date))) return false;
    return kind === "public" ? Boolean(publicHoliday(date)) : !publicHoliday(date);
  });
}

/** Sets a person's leave for a period, or clears it when the kind is empty. */
export async function setLeave(input: { memberId: string; from: string; to: string; kind: string; hours: number; byName: string }): Promise<{ days: LeaveDayRecord[] } | { error: "member" | "kind" | "no-days" }> {
  if (input.kind && !leaveKind(input.kind)) return { error: "kind" };
  const [member] = await db.select().from(farmMembers).where(eq(farmMembers.clerkId, input.memberId));
  if (!member) return { error: "member" };
  const dates = leaveDates(input.from, input.to, input.kind, member.workDays);
  if (!dates.length) return { error: "no-days" };
  await db.transaction(async (tx) => {
    for (const month of [...new Set(dates.map((date) => date.slice(0, 7)))].sort()) await assertMonthOpen(tx, `${month}-01`);
    if (!input.kind) {
      await tx.delete(farmLeaveDays).where(and(eq(farmLeaveDays.memberId, input.memberId), inArray(farmLeaveDays.workDate, dates)));
      return;
    }
    const values = { memberName: member.displayName, kind: input.kind, minutes: Math.round(input.hours * 60), addedByName: input.byName };
    for (const date of dates) {
      await tx.insert(farmLeaveDays).values({ id: `${input.memberId}|${date}`, memberId: input.memberId, workDate: date, ...values })
        .onConflictDoUpdate({ target: farmLeaveDays.id, set: values });
    }
  });
  return { days: await listLeave(input.from, input.to, input.memberId) };
}

// Pay settings

export type PaySettingsValue = { budgetSheetId: string; writesToSheet: boolean; employeeCodes: Record<string, string>; departments: Record<string, string> };

export async function getPaySettings(): Promise<PaySettingsValue> {
  const [row] = await db.select().from(farmPaySettings).where(eq(farmPaySettings.id, 1));
  return { budgetSheetId: row?.budgetSheetId ?? "", writesToSheet: row?.writesToSheet ?? false, employeeCodes: row?.employeeCodes ?? {}, departments: row?.departments ?? {} };
}

const trimmed = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()] as const).filter(([, value]) => value));

/** Null when the budget sheet's link can't be read. */
export async function updatePaySettings(input: { budgetSheet?: string; writesToSheet?: boolean; employeeCodes?: Record<string, string>; departments?: Record<string, string> }): Promise<PaySettingsValue | null> {
  const current = await getPaySettings();
  const budgetSheetId = input.budgetSheet === undefined ? current.budgetSheetId : input.budgetSheet.trim() ? sheetId(input.budgetSheet) : "";
  if (budgetSheetId === null) return null;
  const values = {
    budgetSheetId, writesToSheet: input.writesToSheet ?? current.writesToSheet,
    employeeCodes: trimmed(input.employeeCodes ?? current.employeeCodes), departments: trimmed(input.departments ?? current.departments), updatedAt: new Date(),
  };
  await db.insert(farmPaySettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: farmPaySettings.id, set: values });
  return getPaySettings();
}
