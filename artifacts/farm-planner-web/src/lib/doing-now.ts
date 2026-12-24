import type { FarmTask, TaskInput } from '@workspace/api-client-react';
import type { WhereValue } from '@/components/where-section';
import { rememberStart } from './job-start';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A job found on the spot: urgent, today, mine. Crew jobs still go to Harnold to check. */
export function doingNowInput(what: string, where: WhereValue, today: string, me: { clerkId: string; displayName: string }): TaskInput {
  return {
    task: what.trim(),
    group: 'Property & Grounds',
    urgency: 'Urgent',
    month: MONTHS[Number(today.slice(5, 7)) - 1],
    calendarStart: today,
    scheduledDates: [today],
    assigneeIds: [me.clerkId],
    assigneeNames: [me.displayName],
    assigneeId: me.clerkId,
    assigneeName: me.displayName,
    ...where,
  };
}

/** Saves the job, notes the start on this phone, and pins it when there is signal. */
export async function startDoingNow(
  deps: { saveTask: (task: undefined, input: TaskInput) => Promise<FarmTask>; syncNow: () => Promise<unknown>; pin: (taskId: string) => Promise<unknown> },
  input: TaskInput,
  online: boolean,
  now = Date.now(),
): Promise<FarmTask> {
  const task = await deps.saveTask(undefined, input);
  rememberStart(task.id, now);
  if (online) {
    try {
      await deps.syncNow();
      await deps.pin(task.id);
    } catch {
      // The job is saved and the start is on the phone; the pin is a nice-to-have.
    }
  }
  return task;
}
