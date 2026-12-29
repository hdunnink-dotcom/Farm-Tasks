import type { ClockInput } from '@workspace/api-client-react';
import { dropHours } from './hours-outbox';
import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/** A day on the clock, waiting on the phone for signal. One a day: clock in and clock out made without signal go as one. */
export type ClockEntry = ClockInput & { /** The outbox calls it a job. */ taskId: string };

const key = (scope: string) => `farm-clock-outbox:${scope}`;
const same = (a: ClockEntry, b: ClockEntry) => a.date === b.date;

export const pendingClock = (scope: string) => readOutbox<ClockEntry>(key(scope));

export function queueClock(scope: string, input: ClockInput, now = Date.now()): void {
  const before = pendingClock(scope);
  const old = before.find((entry) => entry.date === input.date);
  const { tap: _tap, ...kept } = old ?? {};
  writeOutbox<ClockEntry>(key(scope), [...before.filter((entry) => entry !== old), { ...kept, ...input, taskId: `clock-${input.date}`, queuedAt: now }]);
  // Older hours for the same job must not land on top of these.
  dropHours(scope, input.date, (input.jobs ?? []).map((job) => job.taskId));
}

export const clockInput = ({ taskId: _taskId, queuedAt: _queuedAt, ...input }: Queued<ClockEntry>): ClockInput => input;

export const flushClock = (scope: string, send: (input: ClockInput) => Promise<unknown>, now = Date.now()) =>
  flushOutbox<ClockEntry>(key(scope), same, (entry) => send(clockInput(entry)), now, 'Your time was not saved.');

export const refusedClock = (scope: string) => readRefused<ClockEntry>(key(scope));
/** Without a message the day goes off the list. */
export const setRefusedClock = (scope: string, entry: Queued<ClockEntry>, message?: string) => setRefused<ClockEntry>(key(scope), same, entry, message);
