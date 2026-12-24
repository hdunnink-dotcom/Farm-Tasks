import { taskDays } from '@workspace/planner-rules';
import type { FarmTask, TaskInput } from '@workspace/api-client-react';
import { addDays, weekStartOf } from './plan-layout';

/** Rain at or above this many millimetres in a day counts as a wet day. */
export const RAIN_DAY_MM = 2;

/** The job's days after moving it off `fromDate` (null when it had no day) onto `toDate`. */
export function movedDates(task: { scheduledDates?: string[]; calendarStart: string }, fromDate: string | null, toDate: string): string[] {
  const current = taskDays(task);
  // Opened without a day (pin panel, job card): a one-day job moves off its day.
  const from = fromDate ?? (current.length === 1 ? current[0] : null);
  const others = current.filter((date) => date !== from);
  // Dropping onto a day the job already has would drop a day: leave it as it is.
  if (others.includes(toDate)) return current;
  return [...others, toDate].sort();
}

/** The day a move starts from when the job is opened without one: today if it is on today, else its first day. */
export function cardFromDate(task: { scheduledDates?: string[]; calendarStart: string }, today: string): string | null {
  const days = taskDays(task);
  return days.includes(today) ? today : days[0] ?? null;
}

/** The update the server needs for a move. */
export function moveInput(task: { task: string }, dates: string[]) {
  return { task: task.task, scheduledDates: dates, calendarStart: dates[0] ?? '' };
}

/** A fresh copy of a job on one day: steps undone, no repeat, files stay on the original. */
export function copyInput(task: FarmTask, date: string): TaskInput {
  return {
    task: task.task, group: task.group, workType: task.workType, urgency: task.urgency, month: task.month, location: task.location,
    latitude: task.latitude, longitude: task.longitude, atlasLink: task.atlasLink, notes: task.notes, link: task.link,
    subtasks: task.subtasks.map((step) => ({ ...step, done: false })),
    assigneeId: task.assigneeId, assigneeName: task.assigneeName, assigneeIds: task.assigneeIds, assigneeNames: task.assigneeNames,
    done: false, calendarStart: date, scheduledDates: [date],
    doBy: task.doBy, estimatedHours: task.estimatedHours, fixedDate: task.fixedDate, weatherNeed: task.weatherNeed, placeIds: task.placeIds,
  };
}

/** Days offered in the move sheet: this week and next, from Monday. */
export function sheetDays(today: string): string[] {
  const monday = weekStartOf(today);
  return Array.from({ length: 14 }, (_, index) => addDays(monday, index));
}

export function rainyDaysFrom(forecast: { days: { date: string; totalRainMm: number }[] } | undefined): string[] {
  return (forecast?.days ?? []).filter((day) => day.totalRainMm >= RAIN_DAY_MM).map((day) => day.date);
}
