import type { FarmTask } from '@workspace/api-client-react';
import { dayOfWeek, taskDays } from '@workspace/planner-rules';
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

/** One pin for each spot, with the number of jobs there. */
export function spotPins(tasks: FarmTask[]): MapPin[] {
  const spots = new Map<string, FarmTask[]>();
  for (const task of tasks) {
    if (!hasTaskCoordinates(task)) continue;
    const spot = `${task.latitude.toFixed(5)},${task.longitude.toFixed(5)}`;
    spots.set(spot, [...(spots.get(spot) ?? []), task]);
  }
  return [...spots.values()].map((jobs) => ({
    id: jobs[0]!.id, lat: jobs[0]!.latitude as number, lng: jobs[0]!.longitude as number, number: jobs.length, done: false,
    label: jobs.length > 1 ? `${jobs.length} jobs here` : jobs[0]!.task,
    jobs: jobs.map((job) => ({ id: job.id, title: job.task, rows: pinRows(job) })),
  }));
}
