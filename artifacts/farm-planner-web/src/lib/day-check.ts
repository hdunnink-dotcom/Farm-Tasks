import type { FarmTask, HoursEntry, SubmittedDay } from '@workspace/api-client-react';
import { dayState, taskDays, type DayState } from '@workspace/planner-rules';

export const dayKey = (memberId: string, date: string) => `${memberId}|${date}`;

/** Submitted days, and whether the hours still match, by "member|date". */
export function submittedStates(entries: HoursEntry[], submitted: SubmittedDay[]): Map<string, DayState> {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const key = dayKey(entry.memberId, entry.date);
    totals.set(key, (totals.get(key) ?? 0) + entry.hours);
  }
  return new Map(submitted.map((day) => {
    const key = dayKey(day.memberId, day.date);
    return [key, dayState(totals.get(key) ?? 0, day.hours)];
  }));
}

export function isMyJob(task: FarmTask, memberId: string): boolean {
  return task.assigneeIds?.length ? task.assigneeIds.includes(memberId) : task.assigneeId === memberId;
}

/** My jobs planned on a day that have none of my hours for that day. */
export function jobsWithoutHours(tasks: FarmTask[], memberId: string, date: string, entries: HoursEntry[]): FarmTask[] {
  const withHours = new Set(entries.filter((entry) => entry.memberId === memberId && entry.date === date).map((entry) => entry.taskId));
  return tasks.filter((task) => isMyJob(task, memberId) && !task.skippedReason && taskDays(task).includes(date) && !withHours.has(task.id));
}
