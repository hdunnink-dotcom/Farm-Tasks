import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushHours, pendingHours, queueHours, refusedHours } from './hours-outbox';

const DAY = 24 * 60 * 60 * 1000;
function refused(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

describe('hours outbox', () => {
  beforeEach(() => localStorage.clear());

  it('keeps one entry a job and day, the newest', () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 }, 1);
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 3 }, 2);
    queueHours('kit', { taskId: 'b', date: '2026-12-17', hours: 1 }, 3);
    expect(pendingHours('kit').map((e) => [e.taskId, e.hours])).toEqual([['a', 3], ['b', 1]]);
  });

  it('keeps each account to itself', () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
    expect(pendingHours('lou')).toEqual([]);
  });

  it('sends the hours and clears them', async () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
    const send = vi.fn().mockResolvedValue(undefined);
    const result = await flushHours('kit', send);
    expect(send).toHaveBeenCalledWith({ taskId: 'a', date: '2026-12-17', hours: 2 });
    expect(result.sent).toBe(1);
    expect(pendingHours('kit')).toEqual([]);
  });

  it('keeps the hours when there is no signal', async () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
    await flushHours('kit', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(pendingHours('kit')).toHaveLength(1);
  });

  it('waits for a job made offline to reach the server, for up to 3 days', async () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 }, 0);
    const send = vi.fn().mockRejectedValue(refused(404, 'Job not found.'));
    await flushHours('kit', send, 2 * DAY);
    expect(pendingHours('kit')).toHaveLength(1);
    const result = await flushHours('kit', send, 4 * DAY);
    expect(pendingHours('kit')).toEqual([]);
    expect(result.dropped).toEqual([{ taskId: 'a', message: 'Job not found.' }]);
  });

  it('drops hours the server refuses and says why', async () => {
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
    const result = await flushHours('kit', vi.fn().mockRejectedValue(refused(403, 'You can only record hours on your own jobs.')));
    expect(pendingHours('kit')).toEqual([]);
    expect(result.dropped[0].message).toBe('You can only record hours on your own jobs.');
    // Never thrown away: they stay on the phone to look at.
    expect(refusedHours('kit')).toMatchObject([{ taskId: 'a', date: '2026-12-17', hours: 2, message: 'You can only record hours on your own jobs.' }]);
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 3 });
    await flushHours('kit', vi.fn().mockResolvedValue(undefined));
    expect(refusedHours('kit')).toEqual([]);
  });

  it('still sends the hours when the phone has no room to keep them', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
    const send = vi.fn().mockResolvedValue(undefined);
    await flushHours('kit', send);
    full.mockRestore();
    expect(send).toHaveBeenCalledTimes(1);
    expect(pendingHours('kit')).toEqual([]);
  });

  it('keeps the hours on errors worth trying again', async () => {
    for (const status of [401, 408, 429]) {
      queueHours('kit', { taskId: 'a', date: '2026-12-17', hours: 2 });
      const result = await flushHours('kit', vi.fn().mockRejectedValue(refused(status, 'Try again')));
      expect(pendingHours('kit')).toHaveLength(1);
      expect(result.dropped).toEqual([]);
    }
  });
});
