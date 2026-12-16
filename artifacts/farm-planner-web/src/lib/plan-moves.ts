import { taskDays } from '@workspace/planner-rules';
import { addDays, weekStartOf } from './plan-layout';

/** Rain at or above this many millimetres in a day counts as a wet day. */
export const RAIN_DAY_MM = 2;

/** The job's days after moving it off `fromDate` (null when it had no day) onto `toDate`. */
export function movedDates(task: { scheduledDates?: string[]; calendarStart: string }, fromDate: string | null, toDate: string): string[] {
  const current = taskDays(task);
  const others = current.filter((date) => date !== fromDate);
  // Dropping onto a day the job already has would drop a day: leave it as it is.
  if (others.includes(toDate)) return current;
  return [...others, toDate].sort();
}

/** The update the server needs for a move. */
export function moveInput(task: { task: string }, dates: string[]) {
  return { task: task.task, scheduledDates: dates, calendarStart: dates[0] ?? '' };
}

/** Days offered in the move sheet: this week and next, from Monday. */
export function sheetDays(today: string): string[] {
  const monday = weekStartOf(today);
  return Array.from({ length: 14 }, (_, index) => addDays(monday, index));
}

export function rainyDaysFrom(forecast: { days: { date: string; totalRainMm: number }[] } | undefined): string[] {
  return (forecast?.days ?? []).filter((day) => day.totalRainMm >= RAIN_DAY_MM).map((day) => day.date);
}
