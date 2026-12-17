import type { FarmTask } from '@workspace/api-client-react';
import { startOf, suggestHours } from './job-start';

/** Hours to offer on Done: from my pin on this job, else from Doing it now on this phone. */
export function suggestedHoursFor(taskId: string, myPin: { taskId: string; pinnedAt: string } | undefined, now: number): number | null {
  const pinStart = myPin?.taskId === taskId ? Date.parse(myPin.pinnedAt) : NaN;
  return suggestHours(Number.isFinite(pinStart) ? pinStart : startOf(taskId), now);
}

/** A done job I was on, or added, that has none of my hours yet. */
export function canAddMyHours(task: FarmTask, memberId: string): boolean {
  if (!task.done || task.skippedReason) return false;
  const onJob = (task.assigneeIds ?? []).includes(memberId) || task.assigneeId === memberId || task.submittedById === memberId;
  return onJob && !(task.workedHours ?? []).some((entry) => entry.memberId === memberId);
}

/**
 * Wraps a page's save so a plain "mark done" (a tick or a menu item) opens the
 * hours sheet first; the sheet then saves the job. Every other change saves as before.
 */
export function askHoursOnDone<T extends FarmTask | undefined, I extends { task: string; done?: boolean }, R>(
  save: (task: T, input: I) => Promise<R>,
  ask: (task: FarmTask) => void,
): (task: T, input: I) => Promise<R> {
  return (task, input) => {
    const plainDone = input.done === true && Object.keys(input).every((key) => key === 'task' || key === 'done');
    if (task && !task.done && plainDone) {
      ask(task);
      return Promise.resolve(task as unknown as R);
    }
    return save(task, input);
  };
}
