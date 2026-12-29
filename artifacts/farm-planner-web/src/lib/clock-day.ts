import type { FarmTask, HoursPeriod } from '@workspace/api-client-react';
import { dayState, quarterHours, shareHours, sortDay, taskDays, timedMinutes, workedMinutes, type ClockTimes, type DayState, type JobTime } from '@workspace/planner-rules';
import type { ClockEntry } from './clock-outbox';
import { isMyJob } from './day-check';
import type { QueuedHours } from './hours-outbox';
import type { Queued } from './outbox';

export type ClockDayView = { clock: ClockTimes | null; /** Hours on jobs and other work. */ total: number; state: DayState };

const lineTotal = (lines: Array<{ hours: number }>) => lines.reduce((sum, line) => sum + line.hours, 0);

/** My day as it stands: what the server has, with what is still on the phone over it. */
export function clockDay(data: HoursPeriod | undefined, memberId: string, date: string, waiting: Array<Queued<ClockEntry>>): ClockDayView {
  const saved = data?.clocks?.find((day) => day.memberId === memberId && day.date === date);
  const mine = waiting.find((entry) => entry.date === date);
  const from = mine && !(mine.tap && saved) ? mine : saved;
  const changed = new Set((mine?.jobs ?? []).map((job) => job.taskId));
  const entries = (data?.entries ?? []).filter((entry) => entry.memberId === memberId && entry.date === date && !changed.has(entry.taskId));
  const total = lineTotal(entries) + lineTotal(mine?.jobs ?? []) + lineTotal(mine?.other ?? []);
  const submitted = mine?.submitHours ?? data?.days?.find((day) => day.memberId === memberId && day.date === date)?.hours;
  return {
    clock: from?.start ? { start: from.start, finish: from.finish || null, breakMinutes: from.breakMinutes } : null,
    total, state: dayState(total, submitted),
  };
}

export type DayRow = { id: string; title: string; /** Hours filled in already. */ saved: number | null; estimate: number | null; /** Other hours: what they were for. */ work?: string };

export const workKey = (category: string, activity: string) => `${category}|${activity}`;

/** The jobs to share a day's hours over: what was planned, what I was on, and what has hours. */
export function dayRows({ data, tasks, memberId, date, waitingHours, waiting }: {
  data: HoursPeriod | undefined; tasks: FarmTask[]; memberId: string; date: string; waitingHours: QueuedHours[]; waiting: Array<Queued<ClockEntry>>;
}): DayRow[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rows = new Map<string, DayRow>();
  const put = (id: string, title: string, saved: number | null) => {
    const row = rows.get(id);
    if (row) row.saved = saved ?? row.saved;
    else rows.set(id, { id, title: byId.get(id)?.task ?? title, saved, estimate: byId.get(id)?.estimatedHours ?? null });
  };
  const planned = tasks.filter((task) => isMyJob(task, memberId) && !task.skippedReason && (task.reviewStatus ?? 'approved') !== 'rejected' && taskDays(task).includes(date));
  for (const task of sortDay(date, planned)) put(task.id, task.task, null);
  for (const time of data?.jobTimes ?? []) if (time.memberId === memberId && time.date === date) put(time.taskId, time.taskTitle, null);
  for (const entry of data?.entries ?? []) if (entry.memberId === memberId && entry.date === date) {
    put(entry.taskId, entry.taskTitle, entry.hours);
    if (entry.taskId.startsWith('other-')) rows.get(entry.taskId)!.work = workKey(entry.category, entry.activity);
  }
  for (const entry of waitingHours) if (entry.date === date) put(entry.taskId, entry.title ?? 'A job', entry.hours);
  for (const job of waiting.find((entry) => entry.date === date)?.jobs ?? []) put(job.taskId, 'A job', job.hours);
  return [...rows.values()];
}

/** Hours for every job: what was filled in or changed stays, the rest is shared out. All puts open time on the jobs too. */
export function fillRows(rows: DayRow[], changed: Record<string, number>, otherHours: number, day: ClockTimes, times: JobTime[], all = false): Record<string, number> {
  const timed = timedMinutes(times, day);
  const hours = quarterHours(workedMinutes(day) ?? 0) - otherHours;
  return shareHours(hours, rows.map((row) => ({ id: row.id, fixed: changed[row.id] ?? row.saved, timed: timed[row.id] ?? 0, estimate: row.estimate })), all);
}

/** The last day before today that was clocked in and never out. */
export function notFinished(data: HoursPeriod | undefined, memberId: string, today: string, waiting: Array<Queued<ClockEntry>>): string | null {
  const dates = (data?.clocks ?? []).filter((day) => day.memberId === memberId && day.date < today).map((day) => day.date);
  for (const entry of waiting) if (entry.date < today && !dates.includes(entry.date)) dates.push(entry.date);
  return dates.sort().reverse().find((date) => clockDay(data, memberId, date, waiting).clock?.finish === null) ?? null;
}
