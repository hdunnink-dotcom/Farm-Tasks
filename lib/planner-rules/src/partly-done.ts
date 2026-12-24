import { isCalendarLinked } from "./calendar-link";
import type { MoveRuleTask } from "./move-rules";
import { dayOfWeek, taskDays } from "./plan-days";

/** A job as Partly done needs it. Dates are Pacific/Auckland YYYY-MM-DD keys. */
export type PartlyDoneTask = MoveRuleTask & {
  scheduledDates?: string[];
  calendarStart: string;
  repeatWeekly?: boolean;
  mix?: unknown[];
};

export type PartlyDoneChoice = { blocked: string } | { planned: string } | { next: string } | { none: true };

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The first day after today on one of the work days, on or before the do by date. */
export function nextWorkDay(today: string, workDays: number[], doBy?: string): string | null {
  for (let step = 1; step <= 28; step++) {
    const day = addDays(today, step);
    if (doBy && day > doBy) return null;
    if (workDays.includes(dayOfWeek(day))) return day;
  }
  return null;
}

/** Why a job can only be left for Harnold, or null when it can carry on. */
export function partlyDoneBlock(task: PartlyDoneTask): string | null {
  if (task.fixedDate || isCalendarLinked(task)) return "This job has a fixed date.";
  if (task.reviewStatus === "pending") return "Harnold has to check this job first.";
  if ((task.recurrence && task.recurrence !== "none") || task.repeatWeekly) return "This job repeats.";
  if ((task.mix?.length ?? 0) > 0) return "Sprays stay with Harnold so the spray days stay right.";
  return null;
}

/**
 * The job's days after a carry-on: past days and today go, later days stay, the carry-on day is added.
 * A job started before its first day has no day to give up, so the carry-on day takes its first day's place.
 */
export function partlyDoneDays(fromDates: string[], today: string, carryOn: string): string[] {
  const later = fromDates.filter((day) => day > today).sort();
  const startedEarly = later.length === fromDates.length;
  return [...new Set([...(startedEarly ? later.slice(1) : later), carryOn])].sort();
}

/** What the Done pop-up offers: a later day the job already has, else the next work day. */
export function partlyDoneChoice(task: PartlyDoneTask, today: string, workDays: number[]): PartlyDoneChoice {
  const blocked = partlyDoneBlock(task);
  if (blocked) return { blocked };
  const planned = taskDays(task).find((day) => day > today);
  if (planned) return { planned };
  const next = nextWorkDay(today, workDays, task.doBy?.trim() || undefined);
  return next ? { next } : { none: true };
}

/** The server's check of a carry-on day, with the job's new days. */
export function checkPartlyDone(
  task: PartlyDoneTask,
  today: string,
  carryOn: string,
): { ok: true; toDates: string[] } | { ok: false; status: 400 | 403; error: string } {
  const blocked = partlyDoneBlock(task);
  if (blocked) return { ok: false, status: 403, error: blocked };
  if (carryOn < today) return { ok: false, status: 400, error: "Pick today or a later day." };
  const doBy = task.doBy?.trim();
  if (doBy && carryOn > doBy) return { ok: false, status: 400, error: `This job must be done by ${doBy}.` };
  return { ok: true, toDates: partlyDoneDays(taskDays(task), today, carryOn) };
}
