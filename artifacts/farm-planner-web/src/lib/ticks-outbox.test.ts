import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushTicks, listToday, pendingTicks, queueTick, refusedTicks } from './ticks-outbox';

const entry = (over = {}) => ({ taskId: 'oil', listId: 'l1', period: '2026-12-21', done: true, title: 'Oil', ...over });
const line = (id: string, tickedBy: string | null = null) => ({ id, text: id, tickedBy, tickedAt: tickedBy && '2026-12-22T00:00:00.000Z' });
const list = { id: 'l1', name: 'Machines', every: 'week' as const, memberIds: [], period: '2026-12-21', lines: [line('oil'), line('water', 'Lou')], missed: ['Tyres'] };
const names = (value: typeof list) => value.lines.map((item) => item.tickedBy);

describe('ticks on the phone', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the last tap on a line, and sends it when there is signal', async () => {
    queueTick('kit', entry(), 1);
    queueTick('kit', entry({ done: false }), 2);
    queueTick('kit', entry({ taskId: 'water' }), 3);
    expect(pendingTicks('kit').map(({ taskId, done }) => [taskId, done])).toEqual([['oil', false], ['water', true]]);
    await flushTicks('kit', vi.fn().mockRejectedValueOnce(new TypeError('no signal')).mockRejectedValueOnce(Object.assign(new Error('Started again.'), { status: 409 })), 4);
    expect(pendingTicks('kit').map(({ taskId }) => taskId)).toEqual(['oil']);
    expect(refusedTicks('kit')).toMatchObject([{ taskId: 'water', message: 'Started again.' }]);
  });

  it("shows this phone's ticks at once, without taking someone else's", () => {
    queueTick('kit', entry());
    queueTick('kit', entry({ taskId: 'water' }));
    expect(names(listToday(list, '2026-12-24', pendingTicks('kit'), 'Kit') as typeof list)).toEqual(['Kit', 'Lou']);
    queueTick('kit', entry({ taskId: 'water', done: false }));
    expect(names(listToday(list, '2026-12-24', pendingTicks('kit'), 'Kit') as typeof list)).toEqual(['Kit', null]);
  });

  it('starts again on Monday, also from the copy kept on the phone', () => {
    queueTick('kit', entry());
    const monday = listToday(list, '2026-12-28', pendingTicks('kit'), 'Kit');
    expect([monday.period, names(monday as typeof list), monday.missed]).toEqual(['2026-12-28', [null, null], []]);
  });
});
