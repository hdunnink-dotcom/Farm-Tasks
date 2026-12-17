import type { HoursEntry } from '@workspace/api-client-react';
import { dayName, weekStart } from './hours-week';
import { shiftDay } from './my-hours';

export type HoursMode = 'week' | 'month';

/** Hours with no work type, as the payroll reports call them. */
export const UNALLOCATED = 'Unallocated';

const MONTH_CODES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const monthFormat = new Intl.DateTimeFormat('en-NZ', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function parts(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year, month, day];
}

function isoDate(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** "2026-12-17" to "2026-12-01". */
export function monthStart(date: string): string {
  const [year, month] = parts(date);
  return isoDate(year, month, 1);
}

/** The days of the week (Monday to Sunday) or the month a day falls in. */
export function periodRange(mode: HoursMode, start: string): { from: string; to: string; days: string[] } {
  if (mode === 'week') {
    const from = weekStart(start);
    const days = Array.from({ length: 7 }, (_, index) => shiftDay(from, index));
    return { from, to: days[6], days };
  }
  const [year, month] = parts(start);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length }, (_, index) => isoDate(year, month, index + 1));
  return { from: days[0], to: days[length - 1], days };
}

/** The first day of the next or previous week or month. */
export function shiftPeriod(mode: HoursMode, start: string, by: -1 | 1): string {
  if (mode === 'week') return shiftDay(weekStart(start), by * 7);
  const [year, month] = parts(start);
  return isoDate(year, month + by, 1);
}

/** "December 2026", or "Mon 14 Dec to Sun 20 Dec". */
export function periodLabel(mode: HoursMode, start: string): string {
  const { from, to } = periodRange(mode, start);
  if (mode === 'week') return `${dayName(from)} to ${dayName(to)}`;
  return monthFormat.format(new Date(`${from}T00:00:00Z`));
}

export type JobRow = { taskId: string; title: string; location: string; perMember: Record<string, number>; total: number };
export type WorkTypeGroup = { category: string; perMember: Record<string, number>; total: number; jobs: JobRow[] };

function add(totals: Record<string, number>, key: string, hours: number): void {
  totals[key] = (totals[key] ?? 0) + hours;
}

function byTotal<T extends { total: number }>(name: (item: T) => string) {
  return (a: T, b: T) => b.total - a.total || name(a).localeCompare(name(b));
}

/** Hours by work type, then by job, each with a total per person. Biggest first. */
export function workBreakdown(entries: HoursEntry[]): WorkTypeGroup[] {
  const groups = new Map<string, WorkTypeGroup>();
  const jobs = new Map<string, JobRow & { latest: string }>();
  for (const entry of entries) {
    const category = entry.category || UNALLOCATED;
    const group = groups.get(category) ?? { category, perMember: {}, total: 0, jobs: [] };
    add(group.perMember, entry.memberId, entry.hours);
    group.total += entry.hours;
    groups.set(category, group);

    const key = `${category}|${entry.taskId}`;
    const job = jobs.get(key) ?? { taskId: entry.taskId, title: entry.taskTitle, location: entry.location, perMember: {}, total: 0, latest: '' };
    if (entry.date >= job.latest) {
      job.latest = entry.date;
      job.title = entry.taskTitle;
      job.location = entry.location;
    }
    add(job.perMember, entry.memberId, entry.hours);
    job.total += entry.hours;
    jobs.set(key, job);
  }
  for (const [key, { latest: _latest, ...job }] of jobs) groups.get(key.slice(0, key.indexOf('|')))?.jobs.push(job);
  const list = [...groups.values()];
  for (const group of list) group.jobs.sort(byTotal<JobRow>((job) => job.title));
  return list.sort(byTotal<WorkTypeGroup>((group) => group.category));
}

/** The team's hours on each day, 0 for days without any. */
export function dayTotals(entries: HoursEntry[], days: string[]): Record<string, number> {
  const totals = Object.fromEntries(days.map((day) => [day, 0]));
  for (const entry of entries) if (entry.date in totals) totals[entry.date] += entry.hours;
  return totals;
}

export type PersonSummary = { memberId: string; memberName: string; total: number; days: number };

/** Each person's hours and the number of days they worked, by name. */
export function personSummaries(entries: HoursEntry[]): PersonSummary[] {
  const people = new Map<string, PersonSummary & { dates: Set<string> }>();
  for (const entry of entries) {
    const person = people.get(entry.memberId) ?? { memberId: entry.memberId, memberName: entry.memberName, total: 0, days: 0, dates: new Set<string>() };
    person.total += entry.hours;
    person.dates.add(entry.date);
    people.set(entry.memberId, person);
  }
  return [...people.values()]
    .map(({ dates, ...person }) => ({ ...person, days: dates.size }))
    .sort((a, b) => a.memberName.localeCompare(b.memberName));
}

/** "PAY-SEP-2026", the ref the payroll reports use. */
export function payRef(monthFrom: string): string {
  const [year, month] = parts(monthFrom);
  return `PAY-${MONTH_CODES[month - 1]}-${year}`;
}

/** Hours to the quarter, with two decimals: "8.00". */
export function printHours(hours: number): string {
  return (Math.round(hours * 4) / 4).toFixed(2);
}

export type TimesheetRow = { date: string; category: string; activity: string; job: string; hours: number; note: string };

/** A person's timesheet lines, by day, then work type, then activity. */
export function timesheetRows(entries: HoursEntry[], memberId: string): TimesheetRow[] {
  return entries
    .filter((entry) => entry.memberId === memberId)
    .map((entry) => ({
      date: entry.date,
      category: entry.category || UNALLOCATED,
      activity: entry.activity,
      job: entry.taskId.startsWith('other-') ? '' : entry.taskTitle,
      hours: entry.hours,
      note: entry.note,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.category.localeCompare(b.category) || a.activity.localeCompare(b.activity));
}

/** Hours per work type on a timesheet, by name. */
export function categoryTotals(rows: TimesheetRow[]): Array<{ category: string; hours: number }> {
  const totals: Record<string, number> = {};
  for (const row of rows) add(totals, row.category, row.hours);
  return Object.entries(totals)
    .map(([category, hours]) => ({ category, hours }))
    .sort((a, b) => a.category.localeCompare(b.category));
}
