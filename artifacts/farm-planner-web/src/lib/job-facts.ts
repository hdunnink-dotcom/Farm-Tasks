import type { FarmTask } from '@workspace/api-client-react';
import { dayLabel } from '@/lib/plan-layout';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** What a job needs from the weather, in words. */
export const WEATHER: Record<string, string> = { dry: 'Needs dry weather', calm: 'Needs calm weather', evening: 'Evening job' };

/** "Fri 12 Feb" */
export function longDay(date: string): string {
  return `${dayLabel(date)} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

export function hoursEach(value: number): string {
  return `${Number(value.toFixed(2))} h a person a day`;
}

/** "Kit 3.5 h, Lou 1 h" over all days. Without hours it is only the names. */
export function workedText(task: Partial<FarmTask>): string {
  const people = new Map<string, { name: string; hours: number }>();
  for (const { memberId, memberName, hours } of task.workedHours ?? []) {
    const person = people.get(memberId) ?? { name: memberName, hours: 0 };
    person.hours += hours;
    people.set(memberId, person);
  }
  return [...people.values()].map(({ name, hours }) => (hours ? `${name} ${Number(hours.toFixed(2))} h` : name)).join(', ');
}
