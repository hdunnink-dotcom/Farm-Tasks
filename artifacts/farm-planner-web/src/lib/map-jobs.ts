import type { FarmTask } from '@workspace/api-client-react';
import { dayOfWeek, taskDays } from '@workspace/planner-rules';
import { markersOf } from '@/lib/job-markers';
import { pinRows, type MapPin } from '@/lib/map-pins';
import { hasTaskCoordinates } from '@/lib/task-map-links';

export const MAP_JOBS = { today: 'Today', week: 'This week', open: 'All open jobs', none: 'No jobs' } as const;
export type MapJobs = keyof typeof MAP_JOBS;

function daysOn(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The jobs still to do for a choice on the map page. */
export function mapJobs(tasks: FarmTask[], which: MapJobs, today: string): FarmTask[] {
  if (which === 'none') return [];
  const open = tasks.filter((task) => !task.done);
  if (which === 'open') return open;
  const from = which === 'today' ? today : daysOn(today, -((dayOfWeek(today) + 6) % 7));
  const to = which === 'today' ? today : daysOn(from, 6);
  return open.filter((task) => taskDays(task).some((day) => day >= from && day <= to));
}

/** One pin for each spot, with the number of jobs there. A job shows on every one of its markers. */
export function spotPins(tasks: FarmTask[]): MapPin[] {
  const spots = new Map<string, { latitude: number; longitude: number; jobs: FarmTask[] }>();
  for (const task of tasks) {
    if (!hasTaskCoordinates(task)) continue;
    for (const { latitude, longitude } of markersOf(task)) {
      const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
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
