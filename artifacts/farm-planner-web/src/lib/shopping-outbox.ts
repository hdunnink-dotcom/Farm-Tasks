import type { ShoppingInput, ShoppingItem, ShoppingList, ShoppingMark, ShoppingMarkStatus } from '@workspace/api-client-react';
import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/** Something added or ticked off, waiting on the phone for signal. */
export type ShoppingEntry = { /** The line's id; the outbox calls it a job. */ taskId: string; title: string } & (
  | { kind: 'add'; input: ShoppingInput; jobName: string }
  | { kind: 'mark'; status: ShoppingMarkStatus; stockAmount: number | null });
export type ShoppingApi = { add: (input: ShoppingInput) => Promise<{ id: string }>; mark: (id: string, mark: ShoppingMark) => Promise<unknown> };

const BOUGHT_SHOWN_MS = 24 * 60 * 60 * 1000;
const key = (scope: string) => `farm-shopping-outbox:${scope}`;
const same = (a: ShoppingEntry, b: ShoppingEntry) => a.taskId === b.taskId && a.kind === b.kind;
const statusOf = (cause: unknown) => (cause as { status?: number } | null)?.status;
/** Lines the server joined with a stock product that was on the list already. */
const joined = new Map<string, string>();

export const pendingShopping = (scope: string) => readOutbox<ShoppingEntry>(key(scope));

function queue(scope: string, entry: ShoppingEntry, now: number): void {
  writeOutbox<ShoppingEntry>(key(scope), [...pendingShopping(scope).filter((item) => !same(item, entry)), { ...entry, queuedAt: now }]);
}

export const queueAdd = (scope: string, input: ShoppingInput, jobName: string, now = Date.now()) =>
  queue(scope, { kind: 'add', taskId: input.id, title: input.name, input, jobName }, now);

/** The last tick on a line counts. */
export const queueMark = (scope: string, item: ShoppingItem, status: ShoppingMarkStatus, stockAmount: number | null, now = Date.now()) =>
  queue(scope, { kind: 'mark', taskId: item.id, title: item.name, status, stockAmount }, now);

export async function sendShopping(entry: Queued<ShoppingEntry>, api: ShoppingApi): Promise<void> {
  if (entry.kind === 'add') {
    const { id } = await api.add(entry.input);
    if (id !== entry.taskId) joined.set(entry.taskId, id);
    return;
  }
  try {
    await api.mark(joined.get(entry.taskId) ?? entry.taskId, { status: entry.status, stockAmount: entry.stockAmount, at: new Date(entry.queuedAt).toISOString() });
  } catch (cause) {
    // Somebody took it off the list since, so there is nothing left to tick.
    if (statusOf(cause) !== 410) throw cause;
  }
}

export const flushShopping = (scope: string, api: ShoppingApi, now = Date.now()) =>
  flushOutbox<ShoppingEntry>(key(scope), same, async (entry) => {
    if (entry.kind === 'mark' && pendingShopping(scope).some((item) => item.kind === 'add' && item.taskId === entry.taskId)) throw new Error('It is not on the list yet.');
    await sendShopping(entry, api);
  }, now, 'The shopping list was not saved.');

export const refusedShopping = (scope: string) => readRefused<ShoppingEntry>(key(scope));
/** Without a message it goes off the list. */
export const setRefusedShopping = (scope: string, entry: Queued<ShoppingEntry>, message?: string) => setRefused<ShoppingEntry>(key(scope), same, entry, message);

const added = (entry: Queued<ShoppingEntry> & { kind: 'add' }, myName: string): ShoppingItem => ({
  id: entry.taskId, name: entry.input.name, amount: entry.input.amount ?? '', shop: entry.input.shop ?? '', neededBy: entry.input.neededBy ?? '', by: entry.input.neededBy ?? '',
  note: entry.input.note ?? '', status: 'needed', productId: '', unit: '', checkPortal: false, taskId: entry.input.taskId ?? '', taskName: entry.jobName,
  addedByName: myName, mine: true, orderedAt: null, boughtAt: null, boughtByName: '',
});

/** The list as it stands now, with what this phone added and ticked. */
export function listNow(list: ShoppingList, waiting: Array<Queued<ShoppingEntry>>, myName: string, now = Date.now()): ShoppingList {
  const mine = waiting.flatMap((entry) => (entry.kind === 'add' && !list.items.some((item) => item.id === entry.taskId) ? [added(entry, myName)] : []));
  const items = [...list.items, ...mine].flatMap((item): ShoppingItem[] => {
    const mark = waiting.find((entry) => entry.kind === 'mark' && entry.taskId === item.id);
    if (mark?.kind !== 'mark' || mark.status === item.status) return [item];
    if (mark.status === 'removed') return [];
    const at = new Date(mark.queuedAt).toISOString();
    return [{
      ...item, status: mark.status, orderedAt: mark.status === 'ordered' ? at : mark.status === 'needed' ? null : item.orderedAt,
      boughtAt: mark.status === 'bought' ? at : null, boughtByName: mark.status === 'bought' ? myName : '',
    }];
  });
  return { ...list, items: items.filter((item) => item.status !== 'bought' || !item.boughtAt || now - Date.parse(item.boughtAt) < BOUGHT_SHOWN_MS) };
}
