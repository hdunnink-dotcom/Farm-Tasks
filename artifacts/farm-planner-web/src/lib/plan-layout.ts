import { DEFAULT_WORK_DAYS, dayOfWeek, taskDays } from '@workspace/planner-rules';

export type ColumnSize = 'wide' | 'narrow';
export type PlanColumns = { weeks: 1 | 2; stacked: boolean; days: { dow: number; size: ColumnSize }[] };

/** Screens this wide and wider show two weeks side by side. */
export const TWO_WEEK_WIDTH = 2200;
/** Narrower than this, days stack one under another (phones). */
export const STACK_WIDTH = 768;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Tue to Thu are the crew's days and get the room; Mon and Fri are extra days; the weekend sits behind a toggle. */
export function planColumns(width: number, showWeekend: boolean): PlanColumns {
  const days: PlanColumns['days'] = [1, 2, 3, 4, 5].map((dow) => ({ dow, size: dow >= 2 && dow <= 4 ? 'wide' : 'narrow' }));
  if (showWeekend) days.push({ dow: 6, size: 'narrow' }, { dow: 0, size: 'narrow' });
  return { weeks: width >= TWO_WEEK_WIDTH ? 2 : 1, stacked: width < STACK_WIDTH, days };
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The Monday on or before a date. */
export function weekStartOf(date: string): string {
  const dow = dayOfWeek(date);
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

/** The date of a weekday (0 Sunday to 6 Saturday) in the week starting on Monday `weekStart`. */
export function dateInWeek(weekStart: string, dow: number): string {
  return addDays(weekStart, dow === 0 ? 6 : dow - 1);
}

export function dayLabel(date: string): string {
  return `${DAY_NAMES[dayOfWeek(date)]} ${Number(date.slice(8, 10))}`;
}

function hoursText(hours: number): string {
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(2))}h`;
}

/** "Kit 7h", "Lou 3h + ?" or "Lou ?" when no job that day has an estimate. */
export function loadText(name: string, load: { hours: number; unknown: number }): string {
  if (!load.hours && load.unknown) return `${name} ?`;
  return `${name} ${hoursText(load.hours)}${load.unknown ? ' + ?' : ''}`;
}

type Assigned = { assigneeIds?: string[]; assigneeId?: string };

export function assigneesOf(task: Assigned): string[] {
  if (task.assigneeIds?.length) return task.assigneeIds;
  return task.assigneeId ? [task.assigneeId] : [];
}

export function filterByPerson<T extends Assigned>(tasks: T[], person: string): T[] {
  if (person === 'all') return tasks;
  return tasks.filter((task) => assigneesOf(task).includes(person));
}

type Plannable = { id: string; task: string; scheduledDates: string[]; calendarStart: string; done: boolean; reviewStatus?: string; doBy?: string };

/** Open jobs not yet on a day, soonest do-by first; jobs with no do-by go last. */
export function toPlanList<T extends Plannable>(tasks: T[]): T[] {
  return tasks
    .filter((task) => !task.done && task.reviewStatus !== 'rejected' && taskDays(task).length === 0)
    .sort((a, b) => {
      const byA = a.doBy || '9999';
      const byB = b.doBy || '9999';
      return byA === byB ? a.task.localeCompare(b.task) : byA < byB ? -1 : 1;
    });
}

/** A FarmTask in the shape the shared planner rules expect. */
export function asPlanTask<T extends Plannable & Assigned & { estimatedHours?: number | null; weatherNeed?: string; dayOrder?: Record<string, number>; fixedDate?: boolean; source: string }>(task: T) {
  return { ...task, assigneeIds: assigneesOf(task), estimatedHours: task.estimatedHours ?? null };
}

/** A person's work days, or the farm's days when they are not known. */
export function workDaysLookup(byId: Record<string, number[]> | undefined): ((memberId: string) => number[]) | undefined {
  if (!byId) return undefined;
  return (memberId) => (byId[memberId]?.length ? byId[memberId] : DEFAULT_WORK_DAYS);
}
