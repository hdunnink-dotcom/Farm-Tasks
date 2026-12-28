import type { Plantings, Trap } from '@workspace/api-client-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dropField, flushField, pendingField, plantingsNow, queueCheck, queueMark, queueTrap, refusedField, trapsNow, type FieldApi } from './field-outbox';

const trapInput = { name: '1', kind: 'Rat and stoat trap', latitude: -41.2, longitude: 172.9, everyDays: 14, note: '', setDay: '2026-12-01' };
const trap = (id: string, extra: Partial<Trap> = {}): Trap => ({ id, ...trapInput, byId: 'lou', byName: 'Lou', removed: false, checks: [], ...extra });
const plantings: Plantings = { releaseFrom: '2026-09-01', marks: [] };
const check = { trapId: 't1', day: '2026-12-20', caught: 'Rat', count: 1, newBait: false, note: '' };
const api = (): FieldApi => ({ mark: vi.fn().mockResolvedValue(undefined), check: vi.fn().mockResolvedValue(undefined), trap: vi.fn().mockResolvedValue(undefined) });
const refuse = (status: number) => Object.assign(new Error('No'), { status });
const NOW = Date.parse('2026-12-29T00:00:00Z');

describe('ticks, checks and traps on the phone', () => {
  beforeEach(() => localStorage.clear());

  it('shows them before they are sent, and once only after', () => {
    queueMark('kit', 'm1', { placeId: 'a', kind: 'released', day: '2026-12-20', note: '', taskId: '' }, 'Area 1', NOW);
    queueTrap('kit', 't2', { ...trapInput, name: '2' }, NOW);
    queueTrap('kit', 't1', { ...trapInput, latitude: -41.3 }, NOW);
    queueCheck('kit', 'c1', check, 'Trap 1', NOW);
    queueCheck('kit', 'c2', { ...check, trapId: 't2' }, 'Trap 2', NOW);
    const waiting = pendingField('kit');
    expect(plantingsNow(plantings, waiting, { id: 'kit', name: 'Kit' }).marks).toMatchObject([{ id: 'm1', placeId: 'a', byId: 'kit', byName: 'Kit', fromJob: false }]);
    expect(plantingsNow({ ...plantings, marks: plantingsNow(plantings, waiting, { id: 'kit', name: 'Kit' }).marks }, waiting, { id: 'kit', name: 'Kit' }).marks).toHaveLength(1);
    const old = { id: 'c0', day: '2026-12-10', caught: '', count: 0, newBait: false, note: '', byId: 'lou', byName: 'Lou' };
    const now = trapsNow([trap('t1', { checks: [old] })], waiting, { id: 'kit', name: 'Kit' });
    expect(now.map(({ id, latitude, checks }) => [id, latitude, checks.map((item) => item.id)])).toEqual([['t1', -41.3, ['c1', 'c0']], ['t2', -41.2, ['c2']]]);
    expect(now[0]!.checks[0]).toMatchObject({ byId: 'kit', byName: 'Kit', caught: 'Rat' });
  });

  it('sends everything in order and keeps only the last change of a trap', async () => {
    queueTrap('kit', 't1', trapInput, 1);
    queueTrap('kit', 't1', { ...trapInput, name: '1b' }, 2);
    queueCheck('kit', 'c1', check, 'Trap 1', 3);
    const calls = api();
    expect(await flushField('kit', calls, NOW)).toMatchObject({ sent: 2 });
    expect(calls.trap).toHaveBeenCalledTimes(1);
    expect(calls.trap).toHaveBeenCalledWith('t1', { ...trapInput, name: '1b' });
    expect(calls.check).toHaveBeenCalledWith('c1', check);
    expect(pendingField('kit')).toEqual([]);
  });

  it('keeps a check whose trap has not arrived yet, and says so when something is refused', async () => {
    queueCheck('kit', 'c1', check, 'Trap 1', NOW - 1000);
    queueMark('kit', 'm1', { placeId: 'a', kind: 'released', day: '2026-12-20', note: '', taskId: '' }, 'Area 1', NOW);
    const calls = { ...api(), check: vi.fn().mockRejectedValue(refuse(404)), mark: vi.fn().mockRejectedValue(refuse(403)) };
    await flushField('kit', calls, NOW);
    expect(pendingField('kit').map(({ taskId }) => taskId)).toEqual(['c1']);
    expect(refusedField('kit')).toMatchObject([{ taskId: 'm1', title: 'Area 1' }]);
  });

  it('forgets something that was not sent yet, and says whether there was any', () => {
    queueCheck('kit', 'c1', check, 'Trap 1', NOW);
    expect(dropField('kit', 'c1')).toBe(true);
    expect(dropField('kit', 'c1')).toBe(false);
    expect(pendingField('kit')).toEqual([]);
  });
});
