import type { TickList } from '@workspace/api-client-react';
import { listPeriod } from '@workspace/planner-rules';
import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/** A tick, or a tick taken off, waiting on the phone for signal. The last one for a line counts. */
export type TickEntry = { /** The line's id; the outbox calls it a job. */ taskId: string; listId: string; period: string; done: boolean; title: string };

const key = (scope: string) => `farm-ticks-outbox:${scope}`;
const same = (a: TickEntry, b: TickEntry) => a.listId === b.listId && a.taskId === b.taskId && a.period === b.period;

export const pendingTicks = (scope: string) => readOutbox<TickEntry>(key(scope));

export function queueTick(scope: string, entry: TickEntry, now = Date.now()): void {
  writeOutbox<TickEntry>(key(scope), [...pendingTicks(scope).filter((item) => !same(item, entry)), { ...entry, queuedAt: now }]);
}

export const flushTicks = (scope: string, send: (entry: Queued<TickEntry>) => Promise<unknown>, now = Date.now()) =>
  flushOutbox<TickEntry>(key(scope), same, send, now, 'The tick was not saved.');

export const refusedTicks = (scope: string) => readRefused<TickEntry>(key(scope));
/** Without a message the tick goes off the list. */
export const setRefusedTicks = (scope: string, entry: Queued<TickEntry>, message?: string) => setRefused<TickEntry>(key(scope), same, entry, message);

/** A list as it stands today: started again when the phone's copy is from last week, and with this phone's own ticks. */
export function listToday(list: TickList, today: string, waiting: Array<Queued<TickEntry>>, myName: string): TickList {
  const period = listPeriod(list.every, today);
  const old = list.period !== period;
  return {
    ...list, period, missed: old ? [] : list.missed,
    lines: list.lines.map((line) => {
      const mine = waiting.find((entry) => entry.listId === list.id && entry.taskId === line.id && entry.period === period);
      if (mine?.done && (old || !line.tickedBy)) return { ...line, tickedBy: myName, tickedAt: new Date(mine.queuedAt).toISOString() };
      return old || mine?.done === false ? { ...line, tickedBy: null, tickedAt: null } : line;
    }),
  };
}
