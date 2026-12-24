import { flushOutbox, readOutbox, writeOutbox, type Queued } from './outbox';

/**
 * Hours wait here on the phone until the server has them, so a Done with no
 * signal still reaches the timesheet. One entry a job and day: the newest wins.
 */
export type HoursEntry = { taskId: string; date: string; hours: number };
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
