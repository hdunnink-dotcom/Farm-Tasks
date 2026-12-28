import type { FarmTask } from '@workspace/api-client-react';
import { formatTaskScheduledDates } from '@/lib/task-calendar';
import { markersOf } from '@/lib/job-markers';
import { hasTaskCoordinates } from '@/lib/task-map-links';

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  number: number;
  done: boolean;
  /** What the pin's card says about the job. */
  rows?: Array<[label: string, value: string]>;
  /** When several jobs share the spot: one card for each. */
  jobs?: Array<{ id: string; title: string; rows: Array<[label: string, value: string]> }>;
};

export function pinRows(task: Partial<FarmTask>): Array<[label: string, value: string]> {
  const who = task.assigneeNames?.length ? task.assigneeNames.join(', ') : task.assigneeName ?? '';
  const when = formatTaskScheduledDates({ calendarStart: task.calendarStart || undefined, scheduledDates: task.scheduledDates }) ?? task.month ?? '';
  const rows: Array<[string, string]> = [['When', when], ['Who', who], ['Where', task.location ?? ''], ['Work', task.workType ?? ''], ['Status', task.done ? 'Done' : '']];
  return rows.filter(([, value]) => value);
}

/**
 * One number for each task that has coordinates, in the order given; every marker of a task carries its number.
 * A task that appears twice (it can sit in more than one week group) gets its pins once.
 */
export function taskPins(tasks: FarmTask[]): MapPin[] {
  const seen = new Set<string>();
  const pins: MapPin[] = [];
  for (const task of tasks) {
    if (seen.has(task.id) || !hasTaskCoordinates(task)) continue;
    seen.add(task.id);
    for (const { latitude, longitude } of markersOf(task)) pins.push({ id: task.id, lat: latitude, lng: longitude, label: task.task, number: seen.size, done: Boolean(task.done), rows: pinRows(task) });
  }
  return pins;
}
