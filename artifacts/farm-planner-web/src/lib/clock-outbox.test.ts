import { beforeEach, expect, it, vi } from 'vitest';
import { flushClock, pendingClock, queueClock, refusedClock } from './clock-outbox';
import { pendingHours, queueHours } from './hours-outbox';

const DAY = '2027-01-05';
beforeEach(() => localStorage.clear());

it('sends clock in and clock out made without signal as one day', async () => {
  queueClock('kit', { date: DAY, start: '08:02', finish: '', breakMinutes: 0, tap: true }, 1);
  queueClock('kit', { date: DAY, start: '08:02', finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 8 }], submitHours: 8 }, 2);
  const send = vi.fn().mockResolvedValue({ clock: [], submitted: true });
  await flushClock('kit', send, 3);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith({ date: DAY, start: '08:02', finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 8 }], submitHours: 8 });
  expect(pendingClock('kit')).toEqual([]);
});

it('keeps the job hours when only the times are changed after', () => {
  queueClock('kit', { date: DAY, start: '08:00', finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 8 }] }, 1);
  queueClock('kit', { date: DAY, start: '07:30', finish: '16:30', breakMinutes: 30 }, 2);
  expect(pendingClock('kit')).toMatchObject([{ start: '07:30', jobs: [{ taskId: 'a', hours: 8 }] }]);
});

it('lets the day win from hours for the same job still waiting on the phone', () => {
  queueHours('kit', { taskId: 'a', date: DAY, hours: 3 });
  queueHours('kit', { taskId: 'a', date: '2027-01-04', hours: 5 });
  queueClock('kit', { date: DAY, start: '08:00', finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 8 }] });
  expect(pendingHours('kit').map(({ date }) => date)).toEqual(['2027-01-04']);
});

it('waits for signal, and keeps what the server refuses with the reason', async () => {
  queueClock('kit', { date: DAY, start: '08:02', finish: '', breakMinutes: 0, tap: true });
  await flushClock('kit', () => Promise.reject(new TypeError('no signal')));
  expect(pendingClock('kit')).toHaveLength(1);
  await flushClock('kit', () => Promise.reject(Object.assign(new Error('That month is approved.'), { status: 409 })));
  expect(pendingClock('kit')).toEqual([]);
  expect(refusedClock('kit')).toMatchObject([{ date: DAY, message: 'That month is approved.' }]);
});
