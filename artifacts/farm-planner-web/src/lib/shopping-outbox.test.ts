import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShoppingItem, ShoppingList } from '@workspace/api-client-react';
import { flushShopping, listNow, pendingShopping, queueAdd, queueMark, refusedShopping } from './shopping-outbox';

const item = (id: string, over: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id, name: id, amount: '', shop: '', neededBy: '', by: '', note: '', status: 'needed', productId: '', unit: '', checkPortal: false,
  taskId: '', taskName: '', addedByName: 'Lou', mine: false, orderedAt: null, boughtAt: null, boughtByName: '', ...over,
});
const list = (...items: ShoppingItem[]): ShoppingList => ({ items, shops: [], canShop: true });
const shown = (value: ShoppingList) => value.items.map(({ id, status }) => [id, status]);
const noSignal = () => vi.fn().mockRejectedValue(new TypeError('no signal'));
const NOW = Date.parse('2027-01-05T00:00:00Z');

describe('shopping on the phone', () => {
  beforeEach(() => localStorage.clear());

  it('shows what this phone added and ticked before it is sent', () => {
    queueAdd('kit', { id: 'rope', name: 'Rope', amount: '20 m', taskId: 't1' }, 'Tie the gate', NOW);
    queueMark('kit', item('nails'), 'bought', null, NOW);
    queueMark('kit', item('tape'), 'ordered', null, NOW);
    queueMark('kit', item('glue'), 'removed', null, NOW);
    const now = listNow(list(item('nails'), item('tape'), item('glue'), item('bolts')), pendingShopping('kit'), 'Kit', NOW);
    expect(shown(now)).toEqual([['nails', 'bought'], ['tape', 'ordered'], ['bolts', 'needed'], ['rope', 'needed']]);
    expect(now.items[0]).toMatchObject({ boughtByName: 'Kit', boughtAt: '2027-01-05T00:00:00.000Z' });
    expect(now.items[3]).toMatchObject({ amount: '20 m', taskId: 't1', taskName: 'Tie the gate', addedByName: 'Kit', mine: true });
  });

  it('does not show something twice once the server has it', () => {
    queueAdd('kit', { id: 'rope', name: 'Rope' }, '', NOW);
    expect(shown(listNow(list(item('rope', { status: 'bought', boughtAt: '2027-01-04T20:00:00Z' })), pendingShopping('kit'), 'Kit', NOW))).toEqual([['rope', 'bought']]);
  });

  it('leaves out what was bought over a day ago when the copy on the phone is old', () => {
    expect(shown(listNow(list(item('nails', { status: 'bought', boughtAt: '2027-01-03T00:00:00Z' })), [], 'Kit', NOW))).toEqual([]);
  });

  it('sends only the last tick, and never before the thing itself was added', async () => {
    queueAdd('kit', { id: 'rope', name: 'Rope' }, '', 1);
    queueMark('kit', item('rope'), 'bought', null, 2);
    queueMark('kit', item('rope'), 'needed', null, 3);
    await flushShopping('kit', { add: noSignal(), mark: vi.fn() }, 4);
    expect(pendingShopping('kit').map(({ kind }) => kind)).toEqual(['add', 'mark']);
    const mark = vi.fn().mockResolvedValue(undefined);
    await flushShopping('kit', { add: vi.fn().mockResolvedValue({ id: 'rope' }), mark }, 5);
    expect(mark.mock.calls).toEqual([['rope', { status: 'needed', stockAmount: null, at: '1970-01-01T00:00:00.003Z' }]]);
    expect(pendingShopping('kit')).toEqual([]);
  });

  it('ticks the line already on the list when the server joined a stock product with it', async () => {
    queueAdd('kit', { id: 'mine', name: 'Sea tonic' }, '', 1);
    queueMark('kit', item('mine'), 'bought', 5, 2);
    const mark = vi.fn().mockResolvedValue(undefined);
    await flushShopping('kit', { add: vi.fn().mockResolvedValue({ id: 'theirs' }), mark }, 3);
    expect(mark).toHaveBeenCalledWith('theirs', expect.objectContaining({ status: 'bought', stockAmount: 5 }));
  });

  it('forgets a tick on something that is gone, and keeps what was refused', async () => {
    const fails = (status: number, message: string) => vi.fn().mockRejectedValue(Object.assign(new Error(message), { status }));
    queueMark('kit', item('nails'), 'bought', null, 1);
    await flushShopping('kit', { add: vi.fn(), mark: fails(410, 'Gone') }, 2);
    expect(refusedShopping('kit')).toEqual([]);
    queueMark('kit', item('nails'), 'bought', null, 1);
    await flushShopping('kit', { add: vi.fn(), mark: fails(403, 'Only the people who do the shopping can tick things off.') }, 2);
    expect(refusedShopping('kit')).toMatchObject([{ taskId: 'nails', message: 'Only the people who do the shopping can tick things off.' }]);
    expect(pendingShopping('kit')).toEqual([]);
  });
});
