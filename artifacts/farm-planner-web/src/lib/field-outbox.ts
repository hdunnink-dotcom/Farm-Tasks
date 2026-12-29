import type { PlantMark, PlantMarkInput, Plantings, Trap, TrapCheck, TrapCheckInput, TrapInput } from '@workspace/api-client-react';
import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/** A planting tick, a trap check, or a trap set or changed, waiting on the phone for signal. */
export type FieldEntry = { /** Its own id; the outbox calls it a job. */ taskId: string; title: string } & (
  | { kind: 'mark'; input: PlantMarkInput }
  | { kind: 'check'; input: TrapCheckInput }
  | { kind: 'trap'; input: TrapInput });
export type FieldApi = { mark: (id: string, input: PlantMarkInput) => Promise<unknown>; check: (id: string, input: TrapCheckInput) => Promise<unknown>; trap: (id: string, input: TrapInput) => Promise<unknown> };

const key = (scope: string) => `farm-field-outbox:${scope}`;
const same = (a: FieldEntry, b: FieldEntry) => a.taskId === b.taskId;

export const pendingField = (scope: string) => readOutbox<FieldEntry>(key(scope));

function queue(scope: string, entry: FieldEntry, now: number): void {
  writeOutbox<FieldEntry>(key(scope), [...pendingField(scope).filter((item) => !same(item, entry)), { ...entry, queuedAt: now }]);
}
export const queueMark = (scope: string, id: string, input: PlantMarkInput, title: string, now = Date.now()) => queue(scope, { kind: 'mark', taskId: id, title, input }, now);
export const queueCheck = (scope: string, id: string, input: TrapCheckInput, title: string, now = Date.now()) => queue(scope, { kind: 'check', taskId: id, title, input }, now);
export const queueTrap = (scope: string, id: string, input: TrapInput, now = Date.now()) => queue(scope, { kind: 'trap', taskId: id, title: `Trap ${input.name}`, input }, now);

/** Forgets something not sent yet. False when it is on its way or already sent. */
export function dropField(scope: string, id: string): boolean {
  const waiting = pendingField(scope);
  const left = waiting.filter(({ taskId }) => taskId !== id);
  if (left.length === waiting.length) return false;
  writeOutbox<FieldEntry>(key(scope), left);
  return true;
}

export function sendField(entry: FieldEntry, api: FieldApi): Promise<unknown> {
  if (entry.kind === 'mark') return api.mark(entry.taskId, entry.input);
  return entry.kind === 'check' ? api.check(entry.taskId, entry.input) : api.trap(entry.taskId, entry.input);
}

export const flushField = (scope: string, api: FieldApi, now = Date.now()) => flushOutbox<FieldEntry>(key(scope), same, (entry) => sendField(entry, api), now, 'That was not saved.');

export const refusedField = (scope: string) => readRefused<FieldEntry>(key(scope));
/** Without a message it goes off the list. */
export const setRefusedField = (scope: string, entry: Queued<FieldEntry>, message?: string) => setRefused<FieldEntry>(key(scope), same, entry, message);

/** What is known, with the ticks this phone still has to send. */
export function plantingsNow(plantings: Plantings, waiting: Array<Queued<FieldEntry>>, me: { id: string; name: string }): Plantings {
  const mine = waiting.flatMap((entry): PlantMark[] => (entry.kind !== 'mark' || plantings.marks.some(({ id }) => id === entry.taskId) ? [] : [{
    id: entry.taskId, placeId: entry.input.placeId, kind: entry.input.kind, day: entry.input.day, note: entry.input.note ?? '', taskId: entry.input.taskId ?? '', counts: entry.input.counts ?? [],
    byId: me.id, byName: me.name, fromJob: false, at: new Date(entry.queuedAt).toISOString(),
  }]));
  // Its job may be known as finished already; the tick stands for it.
  const finished = new Set(mine.map(({ taskId }) => taskId).filter(Boolean));
  return { ...plantings, marks: [...mine, ...plantings.marks.filter((mark) => !mark.fromJob || !finished.has(mark.taskId))].sort((a, b) => b.day.localeCompare(a.day)) };
}

/** Every trap, with the traps and checks this phone still has to send. */
export function trapsNow(traps: Trap[], waiting: Array<Queued<FieldEntry>>, me: { id: string; name: string }): Trap[] {
  const now = traps.map((trap) => ({ ...trap }));
  for (const entry of waiting) {
    if (entry.kind !== 'trap') continue;
    const known = now.find(({ id }) => id === entry.taskId);
    const { setDay, ...changes } = entry.input;
    if (known) Object.assign(known, changes);
    else now.push({ id: entry.taskId, ...changes, note: changes.note ?? '', setDay, byId: me.id, byName: me.name, removed: false, checks: [] });
  }
  return now.map((trap) => {
    const mine = waiting.flatMap((entry): TrapCheck[] => (entry.kind !== 'check' || entry.input.trapId !== trap.id || trap.checks.some(({ id }) => id === entry.taskId) ? [] : [{
      id: entry.taskId, day: entry.input.day, caught: entry.input.caught ?? '', count: entry.input.count ?? 0, newBait: entry.input.newBait ?? false, note: entry.input.note ?? '', byId: me.id, byName: me.name,
    }]));
    return mine.length ? { ...trap, checks: [...mine, ...trap.checks].sort((a, b) => b.day.localeCompare(a.day)) } : trap;
  });
}
