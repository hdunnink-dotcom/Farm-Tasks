import type { FarmTask, WorkedHours } from '@workspace/api-client-react';
import { startOf, suggestHours } from './job-start';

/** Hours to offer on Done: from my pin on this job, else from Doing it now on this phone. */
export function suggestedHoursFor(taskId: string, myPin: { taskId: string; pinnedAt: string } | undefined, now: number): number | null {
  const pinStart = myPin?.taskId === taskId ? Date.parse(myPin.pinnedAt) : NaN;
  return suggestHours(Number.isFinite(pinStart) ? pinStart : startOf(taskId), now);
}

/** A done job I was on, or added, that has none of my hours yet. */
export function canAddMyHours(task: FarmTask, memberId: string): boolean {
  if (!task.done || task.skippedReason) return false;
  const onJob = (task.assigneeIds ?? []).includes(memberId) || task.assigneeId === memberId || task.submittedById === memberId;
  return onJob && !(task.workedHours ?? []).some((entry) => entry.memberId === memberId);
}

/**
 * Wraps a page's save so a plain "mark done" (a tick or a menu item) opens the
 * hours sheet first; the sheet then saves the job. Every other change saves as before.
 */
export function askHoursOnDone<T extends FarmTask | undefined, I extends { task: string; done?: boolean }, R>(
  save: (task: T, input: I) => Promise<R>,
  ask: (task: FarmTask) => void,
): (task: T, input: I) => Promise<R> {
  return (task, input) => {
    const plainDone = input.done === true && Object.keys(input).every((key) => key === 'task' || key === 'done');
    if (task && !task.done && plainDone) {
      ask(task);
      return Promise.resolve(task as unknown as R);
    }
    return save(task, input);
  };
}

/** Crew can add or fix their hours this many days back; the server holds the same line. */
export const HOURS_DAYS_BACK = 14;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function asDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function shiftDay(date: string, days: number): string {
  const moved = asDate(date);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** "Thu 19" */
export function shortDay(date: string): string {
  const day = asDate(date);
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()}`;
}

/** "Thu 19 Dec" */
export function dayName(date: string): string {
  return `${shortDay(date)} ${MONTHS[asDate(date).getUTCMonth()]}`;
}

/**
 * Today, Yesterday, then back by name. One day short of the server's limit, so
 * hours sent from the outbox after midnight still land.
 */
export const HOURS_PICK_DAYS_BACK = HOURS_DAYS_BACK - 1;

export function hoursDayChoices(today: string): Array<{ date: string; label: string }> {
  return Array.from({ length: HOURS_PICK_DAYS_BACK + 1 }, (_, back) => {
    const date = shiftDay(today, -back);
    return { date, label: back === 0 ? 'Today' : back === 1 ? 'Yesterday' : dayName(date) };
  });
}

/** Done is for today; Add my hours starts on the last planned day still in range. */
export function startDayForHours(task: FarmTask, mode: 'done' | 'hours', today: string): string {
  if (mode === 'done') return today;
  const oldest = shiftDay(today, -HOURS_PICK_DAYS_BACK);
  const planned = (task.scheduledDates ?? []).filter((date) => date >= oldest && date <= today).sort();
  return planned.at(-1) ?? today;
}

/** The small note on hours added or changed on a later day, or changed by someone else. */
export function hoursMarker(entry: WorkedHours): string {
  const later = entry.savedOn && entry.savedOn !== entry.date ? shortDay(entry.savedOn) : '';
  if (entry.changedByName) return later ? `changed by ${entry.changedByName} ${later}` : `changed by ${entry.changedByName}`;
  if (!later) return '';
  return `${entry.changed ? 'changed' : 'added'} ${later}`;
}
