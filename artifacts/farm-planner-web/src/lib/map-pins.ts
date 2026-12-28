import type { FarmTask } from '@workspace/api-client-react';
import { formatTaskScheduledDates } from '@/lib/task-calendar';
import { WEATHER, hoursEach, longDay, workedText } from '@/lib/job-facts';
import { markersOf } from '@/lib/job-markers';
import { monthLabel } from '@/lib/task-month';
import { hasTaskCoordinates } from '@/lib/task-map-links';

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  number: number;
  done: boolean;
  /** In place of the number and the usual green, for pins that are not jobs. */
  text?: string;
  color?: string;
  /** Stays put while the other pins are moved around. */
  fixed?: boolean;
  /** What the pin's card says about the job. */
  rows?: Array<[label: string, value: string]>;
  /** When several jobs share the spot: one card for each. */
  jobs?: Array<{ id: string; title: string; rows: Array<[label: string, value: string]> }>;
};

/** Everything the crew may read about a job, for its card on the map. The managers' own notes stay on the job. */
export function pinRows(task: Partial<FarmTask>): Array<[label: string, value: string]> {
  const who = task.assigneeNames?.length ? task.assigneeNames.join(', ') : task.assigneeName ?? '';
  const when = formatTaskScheduledDates({ calendarStart: task.calendarStart || undefined, scheduledDates: task.scheduledDates }) ?? (/^\d{4}-\d{2}$/.test(task.month ?? '') ? monthLabel(task.month!) : task.month ?? '');
  const rows: Array<[string, string]> = [
    ['When', when],
    ['Do by', task.doBy ? longDay(task.doBy) : ''],
    ['Who', who],
    ['Where', task.location ?? ''],
    ['Work', task.workType ?? ''],
    ['Urgency', task.urgency === 'Urgent' || task.urgency === 'High' ? task.urgency : ''],
    ['Hours', task.estimatedHours ? hoursEach(task.estimatedHours) : ''],
    ['Weather', WEATHER[task.weatherNeed ?? ''] ?? ''],
    ['Mix', task.mix?.length ? ['Per 100 L', ...task.mix.map(({ name, amount, unit }) => `${name} ${amount} ${unit}`)].join('\n') : ''],
    ['Steps', (task.subtasks ?? []).map(({ title, done }) => `${done ? '✓' : '○'} ${title}`).join('\n')],
    ['Notes', task.notes?.trim() ?? ''],
    ['Crew notes', (task.crewNotes ?? []).map(({ memberName, text }) => `${memberName}: ${text}`).join('\n')],
    ['Photos', task.attachments?.length ? `${task.attachments.length}, open the job to see ${task.attachments.length === 1 ? 'it' : 'them'}` : ''],
    ['Worked', workedText(task)],
    ['Status', task.skippedReason ? `Skipped: ${task.skippedReason}` : task.done ? 'Done' : ''],
  ];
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
