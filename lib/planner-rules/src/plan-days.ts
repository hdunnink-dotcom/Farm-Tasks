import { checkWorkerMove, type MoveRuleTask } from "./move-rules";
import { isCalendarLinked } from "./calendar-link";

/** The fields the planner screens need from a job. */
export type PlanTask = MoveRuleTask & {
  id: string;
  task?: string;
  scheduledDates: string[];
  calendarStart: string;
  assigneeIds: string[];
  estimatedHours?: number | null;
  weatherNeed?: string;
  dayOrder?: Record<string, number>;
};

export type MoveWarningKind = "rain" | "full" | "extraDay" | "afterDoBy" | "fixed" | "pending" | "past";
export type MoveWarning = { kind: MoveWarningKind; text: string };

export const DAY_HOURS = 8;
/** The farm's usual days, Sunday 0: Tue, Wed, Thu. */
export const DEFAULT_WORK_DAYS = [2, 3, 4];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Today's (or any moment's) calendar date in Pacific/Auckland, as YYYY-MM-DD. */
export function aucklandDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** 0 for Sunday to 6 for Saturday, from a YYYY-MM-DD key. */
export function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** The days a job is on: its scheduled dates, else the day of its calendar start. */
export function taskDays(task: { scheduledDates?: string[]; calendarStart: string }): string[] {
  if (task.scheduledDates?.length) return [...new Set(task.scheduledDates)].sort();
  const start = task.calendarStart.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(start) ? [start] : [];
}

function startTime(task: { calendarStart: string }, date: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(task.calendarStart);
  // A start time only counts on its own day; other linked days have no time.
  return match && match[1] === date ? match[2] : "";
}

/** Jobs for one day: set order first, then start time, then title. Stale orders on other days are ignored. */
export function sortDay<T extends { id: string; task?: string; calendarStart: string; dayOrder?: Record<string, number> }>(
  date: string,
  tasks: T[],
): T[] {
  return [...tasks].sort((a, b) => {
    const orderA = a.dayOrder?.[date];
    const orderB = b.dayOrder?.[date];
    if (orderA != null || orderB != null) {
      if (orderA == null) return 1;
      if (orderB == null) return -1;
      if (orderA !== orderB) return orderA - orderB;
    }
    const timeA = startTime(a, date);
    const timeB = startTime(b, date);
    if (timeA !== timeB) {
      if (!timeA) return 1;
      if (!timeB) return -1;
      return timeA < timeB ? -1 : 1;
    }
    return (a.task ?? a.id).localeCompare(b.task ?? b.id);
  });
}

/** Planned hours per person on a day. Jobs with no estimate are counted as unknown, never as 0. */
export function dayLoads(date: string, tasks: PlanTask[]): Record<string, { hours: number; unknown: number }> {
  const loads: Record<string, { hours: number; unknown: number }> = {};
  for (const task of tasks) {
    if (task.reviewStatus === "rejected" || !taskDays(task).includes(date)) continue;
    for (const person of task.assigneeIds) {
      const load = (loads[person] ??= { hours: 0, unknown: 0 });
      if (task.estimatedHours == null) load.unknown += 1;
      else load.hours += task.estimatedHours;
    }
  }
  return loads;
}

/** Short warnings for putting a job on a day, in the same words the server uses when it refuses. */
export function moveWarnings(
  task: PlanTask,
  toDate: string,
  ctx: {
    today: string; tasks: PlanTask[]; rainyDays: string[]; workDays?: number[]; names?: Record<string, string>;
    /** Each person's work days; the day is extra when none of the people on the job work it. */
    workDaysFor?: (memberId: string) => number[];
  },
): MoveWarning[] {
  const warnings: MoveWarning[] = [];
  const check = checkWorkerMove(task, [], [toDate], ctx.today);
  if (task.fixedDate || isCalendarLinked(task)) {
    warnings.push({ kind: "fixed", text: "This job has a fixed date. Ask Harnold to move it." });
  } else if (task.reviewStatus === "pending") {
    warnings.push({ kind: "pending", text: "Harnold has to check this job before it can move." });
  } else if (!check.ok) {
    warnings.push({ kind: toDate < ctx.today ? "past" : "afterDoBy", text: check.error });
  }

  if ((task.weatherNeed === "dry" || task.weatherNeed === "calm") && ctx.rainyDays.includes(toDate)) {
    warnings.push({ kind: "rain", text: "Rain forecast" });
  }

  const others = ctx.tasks.filter((other) => other.id !== task.id);
  const loads = dayLoads(toDate, others);
  for (const person of task.assigneeIds) {
    const total = (loads[person]?.hours ?? 0) + (task.estimatedHours ?? 0);
    if (total > DAY_HOURS) {
      const name = ctx.names?.[person] ?? "Someone";
      warnings.push({ kind: "full", text: `${name} over ${DAY_HOURS} h (${total} h)` });
    }
  }

  const dow = dayOfWeek(toDate);
  const farmDays = ctx.workDays ?? DEFAULT_WORK_DAYS;
  const worked = ctx.workDaysFor && task.assigneeIds.length
    ? task.assigneeIds.some((person) => ctx.workDaysFor!(person).includes(dow))
    : farmDays.includes(dow);
  if (!worked) {
    warnings.push({ kind: "extraDay", text: dow === 0 || dow === 6 ? "Weekend" : `Extra day (${DAY_NAMES[dow]})` });
  }
  return warnings;
}
