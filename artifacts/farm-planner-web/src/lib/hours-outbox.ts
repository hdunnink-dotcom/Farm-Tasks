import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/**
 * Hours wait here on the phone until the server has them, so a Done with no
 * signal still reaches the timesheet. One entry a job and day: the newest wins.
 */
export type HoursEntry = { taskId: string; date: string; hours: number; /** The job's name, to show when the server refuses the hours. */ title?: string };
export type QueuedHours = Queued<HoursEntry>;

const key = (scope: string) => `farm-hours-outbox:${scope}`;
const same = (a: HoursEntry, b: HoursEntry) => a.taskId === b.taskId && a.date === b.date;

export function pendingHours(scope: string): QueuedHours[] {
  return readOutbox<HoursEntry>(key(scope));
}

export function queueHours(scope: string, entry: HoursEntry, now = Date.now()): void {
  writeOutbox<HoursEntry>(key(scope), [...pendingHours(scope).filter((item) => !same(item, entry)), { ...entry, queuedAt: now }]);
}

export function flushHours(scope: string, send: (entry: HoursEntry) => Promise<unknown>, now = Date.now()) {
  return flushOutbox<HoursEntry>(key(scope), same, ({ taskId, date, hours }) => send({ taskId, date, hours }), now, 'The hours were not saved.');
}

export const refusedHours = (scope: string) => readRefused<HoursEntry>(key(scope));
/** Without a message the entry goes off the list. */
export const setRefusedHours = (scope: string, entry: QueuedHours, message?: string) => setRefused<HoursEntry>(key(scope), same, entry, message);

/** Takes waiting hours off the phone, because the whole day was filled in after them. */
export function dropHours(scope: string, date: string, taskIds: string[]): void {
  const before = pendingHours(scope);
  const left = before.filter((entry) => entry.date !== date || !taskIds.includes(entry.taskId));
  if (left.length < before.length) writeOutbox<HoursEntry>(key(scope), left);
}
