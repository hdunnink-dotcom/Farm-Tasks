import type { TaskRecurrence } from '@workspace/api-client-react';
import { calendarStartDayKey } from './task-calendar';

/** Everything on the job form that says when a job happens. */
export type When = {
  month: string;
  doBy: string;
  /** The planned day, with a time when one is set. */
  calendarStart: string;
  recurrence: TaskRecurrence;
  scheduledDates: string[];
};

const isMonth = (month: string) => /^\d{4}-\d{2}$/.test(month);
const plannedDay = (when: When) => calendarStartDayKey(when.calendarStart) ?? '';
const repeats = (when: When) => when.recurrence !== 'none';

export function monthEnd(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** The last day of the job's month is taken as filled in by the form, so it may move along with the month. */
const isMonthEnd = ({ doBy }: When) => Boolean(doBy) && doBy === monthEnd(doBy.slice(0, 7));

/** A planned day decides the month; without one it is the month picked. */
export const shownMonth = (when: When): string => plannedDay(when).slice(0, 7) || when.month;

/** A month fills in Do by. A repeating job gets none, as it would stop the later rounds. */
export function withMonth(when: When, month: string, setsDoBy: boolean): When {
  if (!setsDoBy) return { ...when, month };
  if (!month) return { ...when, month, doBy: '' };
  if (!isMonth(month) || repeats(when) || when.doBy.slice(0, 7) === month) return { ...when, month };
  return { ...when, month, doBy: monthEnd(month) };
}

export function withDoBy(when: When, doBy: string): When {
  return { ...when, doBy, month: doBy && !plannedDay(when) ? doBy.slice(0, 7) : when.month };
}

export function withPlannedDay(when: When, calendarStart: string, setsDoBy: boolean): When {
  const before = plannedDay(when);
  const next = { ...when, calendarStart, scheduledDates: when.scheduledDates.filter((date) => date !== before) };
  const month = plannedDay(next).slice(0, 7);
  if (!month) return next;
  return { ...next, month, doBy: setsDoBy && isMonthEnd(when) && !repeats(when) ? monthEnd(month) : when.doBy };
}

export function withRepeat(when: When, recurrence: TaskRecurrence): When {
  return { ...when, recurrence, doBy: recurrence !== 'none' && isMonthEnd(when) ? '' : when.doBy };
}

export function whenWarning(when: When): string {
  const last = [plannedDay(when), ...when.scheduledDates].sort().at(-1) ?? '';
  return when.doBy && last > when.doBy ? 'The planned day is after the Do by date.' : '';
}
