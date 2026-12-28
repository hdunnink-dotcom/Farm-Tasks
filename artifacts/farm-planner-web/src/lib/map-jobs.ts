import type { FarmTask } from '@workspace/api-client-react';
import { dayOfWeek, taskDays } from '@workspace/planner-rules';
import { markersOf, moveMarker, withMarkers } from '@/lib/job-markers';
import { pinRows, type MapPin } from '@/lib/map-pins';
import { hasTaskCoordinates } from '@/lib/task-map-links';

export const MAP_JOBS = {
  today: 'Today', week: 'This week', month: 'This month', nextMonth: 'Next month', months3: 'Next 3 months', months6: 'Next half year', year: 'Next year', open: 'All open jobs', none: 'No jobs',
} as const;
export type MapJobs = keyof typeof MAP_JOBS;

function daysOn(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The same day a number of months on, or the last day of that month when it is shorter. */
function monthsOn(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}

/** First and last day of a choice. The longer ones look ahead from today. */
function range(which: Exclude<MapJobs, 'open' | 'none'>, today: string): [from: string, to: string] {
  if (which === 'today') return [today, today];
  if (which === 'week') {
    const monday = daysOn(today, -((dayOfWeek(today) + 6) % 7));
    return [monday, daysOn(monday, 6)];
  }
  if (which === 'month' || which === 'nextMonth') {
    const month = (which === 'month' ? today : monthsOn(`${today.slice(0, 7)}-01`, 1)).slice(0, 7);
    return [`${month}-01`, `${month}-31`];
  }
  return [today, monthsOn(today, { months3: 3, months6: 6, year: 12 }[which])];
}

/** The jobs still to do for a choice on the map page. */
export function mapJobs(tasks: FarmTask[], which: MapJobs, today: string): FarmTask[] {
  if (which === 'none') return [];
  const open = tasks.filter((task) => !task.done);
  if (which === 'open') return open;
  const [from, to] = range(which, today);
  return open.filter((task) => taskDays(task).some((day) => day >= from && day <= to));
}

const OFTEN = ['weekly', 'biweekly', 'every4weeks', 'monthly'];
const PROGRAMME = ['Spraying', 'Ground application', 'Scouting and monitoring', 'Mowing and mulching'];
const ONCE_A_YEAR = /\b(?:soil|leaf|tissue|water)\s+(?:re)?tests?\b|\bretest\b/i;

/** Work that comes back all the time: orchard sprays, what the Orchard calendar plans for the season, and jobs that repeat every month or more often. */
export function isRegularJob(task: FarmTask): boolean {
  if (task.repeatWeekly || OFTEN.includes(task.recurrence ?? '')) return true;
  if (task.group !== 'Orchards' || ONCE_A_YEAR.test(task.task)) return false;
  return task.workType === 'Spraying' || (Boolean(task.calendarEventId) && PROGRAMME.includes(task.workType ?? ''));
}

const REGULAR_KEY = 'farm-map-regular-jobs';
/** Whether the regular jobs were left on, on this phone or computer. */
export function regularJobsKept(): boolean {
  try { return localStorage.getItem(REGULAR_KEY) !== 'off'; } catch { return true; }
}
export function keepRegularJobs(on: boolean): void {
  try { localStorage.setItem(REGULAR_KEY, on ? 'on' : 'off'); } catch { /* They are on again next time. */ }
}

const spotKey = ({ latitude, longitude }: { latitude: number; longitude: number }) => `${latitude.toFixed(5)},${longitude.toFixed(5)}`;

/** One pin for each spot, with the number of jobs there. A job shows on every one of its markers. */
export function spotPins(tasks: FarmTask[]): MapPin[] {
  const spots = new Map<string, { latitude: number; longitude: number; jobs: FarmTask[] }>();
  for (const task of tasks) {
    if (!hasTaskCoordinates(task)) continue;
    for (const { latitude, longitude } of markersOf(task)) {
      const key = spotKey({ latitude, longitude });
      const spot = spots.get(key) ?? { latitude, longitude, jobs: [] };
      if (!spot.jobs.includes(task)) spot.jobs.push(task);
      spots.set(key, spot);
    }
  }
  const used = new Set<string>();
  return [...spots].map(([key, { latitude, longitude, jobs }]) => {
    const [first] = jobs;
    const id = used.has(first!.id) ? `${first!.id}@${key}` : first!.id;
    used.add(id);
    return {
      id, lat: latitude, lng: longitude, number: jobs.length, done: false,
      label: jobs.length > 1 ? `${jobs.length} jobs here` : first!.task,
      jobs: jobs.map((job) => ({ id: job.id, title: job.task, rows: pinRows(job) })),
    };
  });
}

/** What to save for the jobs whose pins were dragged. Jobs that share a pin move together; their markers elsewhere stay. */
export function movedJobs(tasks: FarmTask[], moves: Record<string, { latitude: number; longitude: number }>, at: string): Array<{ task: FarmTask; spots: ReturnType<typeof withMarkers> }> {
  const pins = spotPins(tasks).filter(({ id }) => moves[id]);
  return tasks.flatMap((task) => {
    const before = markersOf(task);
    let after = before;
    for (const pin of pins) {
      if (!pin.jobs!.some(({ id }) => id === task.id)) continue;
      const { latitude, longitude } = moves[pin.id]!;
      for (const marker of before) if (spotKey(marker) === spotKey({ latitude: pin.lat, longitude: pin.lng })) after = moveMarker(after, marker.id, latitude, longitude);
    }
    return after === before ? [] : [{ task, spots: withMarkers(after, at) }];
  });
}

export type PrintedMap = { spots: Array<{ number: number; latitude: number; longitude: number }>; jobs: Array<{ task: FarmTask; numbers: number[] }> };

/** The numbers on a printed map, first day first, and the jobs at each. Only what the picture shows. */
export function printedMap(tasks: FarmTask[], today: string, inView: (spot: { latitude: number; longitude: number }) => boolean): PrintedMap {
  const dayOf = (task: FarmTask) => { const days = taskDays(task); return days.find((day) => day >= today) ?? days.at(-1) ?? '9999'; };
  const spots = new Map<string, PrintedMap['spots'][number]>();
  const jobs = tasks.filter(hasTaskCoordinates).map((task) => ({ task, day: dayOf(task) })).sort((a, b) => a.day.localeCompare(b.day)).flatMap(({ task }) => {
    const numbers = markersOf(task).filter(inView).map(({ latitude, longitude }) => {
      const key = spotKey({ latitude, longitude });
      const spot = spots.get(key) ?? { number: spots.size + 1, latitude, longitude };
      spots.set(key, spot);
      return spot.number;
    });
    return numbers.length ? [{ task, numbers: [...new Set(numbers)].sort((a, b) => a - b) }] : [];
  });
  return { spots: [...spots.values()], jobs: jobs.sort((a, b) => a.numbers[0]! - b.numbers[0]!) };
}
