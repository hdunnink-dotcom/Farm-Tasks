import type { HoursEntry, HoursEvent } from '@workspace/api-client-react';
import { HOURS_DAYS_BACK, dayName, hoursMarker, shiftDay, shortDay } from './my-hours';

/** The Monday of the week a day falls in. */
export function weekStart(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return shiftDay(date, -((weekday + 6) % 7));
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => shiftDay(monday, index));
}

/** Hours as Harnold reads them: 2, 2.5, 1.75. */
export function hoursText(hours: number): string {
  return String(Math.round(hours * 100) / 100);
}

export type TeamRow = { memberId: string; memberName: string; perDay: Record<string, number>; lateDays: Set<string>; total: number };

export type TeamPerson = { id: string; name: string };

/** A row a person, with day totals, the total and the days with late or changed hours. People given get a row without hours too. */
export function teamWeek(entries: HoursEntry[], days: string[], people: TeamPerson[] = []): TeamRow[] {
  const rows = new Map<string, TeamRow>(people.map(({ id, name }) => [id, { memberId: id, memberName: name, perDay: {}, lateDays: new Set<string>(), total: 0 }]));
  for (const entry of entries) {
    if (!days.includes(entry.date)) continue;
    const row = rows.get(entry.memberId) ?? { memberId: entry.memberId, memberName: entry.memberName, perDay: {}, lateDays: new Set<string>(), total: 0 };
    row.perDay[entry.date] = (row.perDay[entry.date] ?? 0) + entry.hours;
    row.total += entry.hours;
    if (hoursMarker(entry)) row.lateDays.add(entry.date);
    rows.set(entry.memberId, row);
  }
  return [...rows.values()].sort((a, b) => a.memberName.localeCompare(b.memberName));
}

const whenFormat = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
});

/** "Sat 19 Dec 7:42 pm" in farm time. */
function when(at: string): string {
  const parts = Object.fromEntries(whenFormat.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
}

/** "Sat 19 Dec 7:42 pm, Harnold changed Kit, Mow orchard rows, Wed 16: 2 h to 2.5 h" */
export function historyLine(event: HoursEvent): string {
  const who = event.byId === event.memberId ? '' : ` ${event.memberName},`;
  const hours = (value: number | null) => `${hoursText(value ?? 0)} h`;
  const change = event.action === 'changed' ? `${hours(event.oldHours)} to ${hours(event.newHours)}`
    : event.action === 'added' ? hours(event.newHours) : hours(event.oldHours);
  return `${when(event.at)}, ${event.byName} ${event.action}${who} ${event.taskTitle}, ${shortDay(event.date)}: ${change}`;
}

/** Crew fix their own hours for the last 14 days; Harnold fixes anyone's, any day. */
export function canEditHours(entry: HoursEntry, who: { meId: string; isHarnold: boolean; today: string }): boolean {
  if (who.isHarnold) return true;
  return entry.memberId === who.meId && entry.date >= shiftDay(who.today, -HOURS_DAYS_BACK) && entry.date <= who.today;
}

export { dayName };
