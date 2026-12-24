import { afterEach, describe, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';
import { doingNowInput, startDoingNow } from './doing-now';
import { startOf } from './job-start';

afterEach(() => localStorage.clear());

const ME = { clerkId: 'kit', displayName: 'Kit' };
const WHERE = { location: 'Top gully', latitude: -41.1, longitude: 172.9, locationCapturedAt: null, placeIds: ['p2'] };

describe('doingNowInput', () => {
  it('makes an urgent job for today, assigned to me, at the picked place', () => {
    expect(doingNowInput('  Fix the trough leak ', WHERE, '2026-12-17', ME)).toEqual({
      task: 'Fix the trough leak', group: 'Property & Grounds', urgency: 'Urgent', month: 'December',
      calendarStart: '2026-12-17', scheduledDates: ['2026-12-17'],
      assigneeIds: ['kit'], assigneeNames: ['Kit'], assigneeId: 'kit', assigneeName: 'Kit',
      location: 'Top gully', latitude: -41.1, longitude: 172.9, locationCapturedAt: null, placeIds: ['p2'],
    });
  });
});

describe('startDoingNow', () => {
  const saved = testJob('new-1', { task: 'Fix the trough leak' });

  it('saves the job, remembers the start and pins it when online', async () => {
    const order: string[] = [];
    const deps = {
      saveTask: vi.fn(async () => { order.push('save'); return saved; }),
      syncNow: vi.fn(async () => { order.push('sync'); }),
      pin: vi.fn(async () => { order.push('pin'); }),
    };
    const task = await startDoingNow(deps, doingNowInput('Fix the trough leak', WHERE, '2026-12-17', ME), true, 1_000);
    expect(task).toBe(saved);
    expect(order).toEqual(['save', 'sync', 'pin']);
    expect(deps.pin).toHaveBeenCalledWith('new-1');
    expect(startOf('new-1')).toBe(1_000);
  });

  it('only saves and remembers the start when offline', async () => {
    const deps = { saveTask: vi.fn(async () => saved), syncNow: vi.fn(), pin: vi.fn() };
    await startDoingNow(deps, doingNowInput('Fix the trough leak', WHERE, '2026-12-17', ME), false, 2_000);
    expect(deps.syncNow).not.toHaveBeenCalled();
    expect(deps.pin).not.toHaveBeenCalled();
    expect(startOf('new-1')).toBe(2_000);
  });

  it('keeps the job when the pin fails', async () => {
    const deps = { saveTask: vi.fn(async () => saved), syncNow: vi.fn(async () => undefined), pin: vi.fn(async () => { throw new Error('no'); }) };
    await expect(startDoingNow(deps, doingNowInput('Fix it', WHERE, '2026-12-17', ME), true, 3_000)).resolves.toBe(saved);
    expect(startOf('new-1')).toBe(3_000);
  });
});
