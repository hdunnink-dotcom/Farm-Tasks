import { describe, expect, it } from 'vitest';
import type { FarmTask, HoursEntry, HoursPeriod } from '@workspace/api-client-react';
import { clockDay, dayRows, fillRows, notFinished } from './clock-day';

const DAY = '2027-01-05';
const task = (id: string, more: Partial<FarmTask> = {}) => ({ id, task: `Job ${id}`, done: false, scheduledDates: [DAY], calendarStart: DAY, assigneeIds: ['kit'], subtasks: [], ...more }) as unknown as FarmTask;
const entry = (taskId: string, hours: number, more: Partial<HoursEntry> = {}) => ({ memberId: 'kit', taskId, taskTitle: `Job ${taskId}`, date: DAY, hours, category: '', activity: '', ...more }) as unknown as HoursEntry;
const period = (more: Partial<HoursPeriod> = {}): HoursPeriod => ({ from: DAY, to: DAY, entries: [], history: [], days: [], clocks: [], jobTimes: [], ...more });
const clock = (date: string, start: string, finish = '') => ({ memberId: 'kit', memberName: 'Kit', date, start, finish, breakMinutes: finish ? 30 : 0, changedByName: '' });
const waiting = (more: object) => ({ taskId: `clock-${DAY}`, date: DAY, start: '08:00', finish: '', breakMinutes: 0, queuedAt: 1, ...more });

describe('clockDay', () => {
  it('shows what the server has', () => {
    const day = clockDay(period({ clocks: [clock(DAY, '08:02', '16:32')], entries: [entry('a', 8)], days: [{ memberId: 'kit', memberName: 'Kit', date: DAY, hours: 8, submittedAt: '' }] }), 'kit', DAY, []);
    expect(day).toMatchObject({ clock: { start: '08:02', finish: '16:32', breakMinutes: 30 }, total: 8, state: 'submitted' });
  });
  it('puts what is still on the phone over it', () => {
    const day = clockDay(period({ clocks: [clock(DAY, '08:02')], entries: [entry('a', 2), entry('b', 1)] }), 'kit', DAY, [waiting({ finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 7 }, { taskId: 'b', hours: 0 }], other: [{ category: 'Admin', activity: '', hours: 1 }], submitHours: 8 })]);
    expect(day).toMatchObject({ clock: { start: '08:00', finish: '16:30' }, total: 8, state: 'submitted' });
  });
  it('keeps the first clock in when two phones tapped', () => {
    expect(clockDay(period({ clocks: [clock(DAY, '07:55')] }), 'kit', DAY, [waiting({ tap: true })]).clock?.start).toBe('07:55');
  });
  it('is off the clock again when that is waiting', () => {
    expect(clockDay(period({ clocks: [clock(DAY, '07:55')] }), 'kit', DAY, [waiting({ start: '' })]).clock).toBeNull();
  });
});

describe('dayRows', () => {
  it('has the planned jobs, jobs I was on and jobs with hours, once each', () => {
    const tasks = [task('a', { estimatedHours: 4 }), task('b', { scheduledDates: ['2027-01-04'] }), task('c', { skippedReason: 'Rain' }), task('d', { assigneeIds: ['lou'] })];
    const data = period({ entries: [entry('a', 3), entry('other-x', 1, { taskTitle: 'Admin', category: 'Admin' })], jobTimes: [{ memberId: 'kit', date: DAY, taskId: 'b', taskTitle: 'Job b', start: '08:00', finish: '09:30' }] });
    expect(dayRows({ data, tasks, memberId: 'kit', date: DAY, waitingHours: [], waiting: [] })).toEqual([
      { id: 'a', title: 'Job a', saved: 3, estimate: 4 }, { id: 'b', title: 'Job b', saved: null, estimate: null }, { id: 'other-x', title: 'Admin', saved: 1, estimate: null, work: 'Admin|' },
    ]);
  });
  it('counts hours from Done that are still on the phone', () => {
    expect(dayRows({ data: period(), tasks: [], memberId: 'kit', date: DAY, waiting: [], waitingHours: [{ taskId: 'z', date: DAY, hours: 2, title: 'Mow', queuedAt: 1 }] })).toEqual([{ id: 'z', title: 'Mow', saved: 2, estimate: null }]);
  });
});

it('fills the open jobs from the time on them and the plan, and leaves filled in ones', () => {
  const rows = [{ id: 'a', title: 'a', saved: 2, estimate: null }, { id: 'b', title: 'b', saved: null, estimate: 1 }, { id: 'c', title: 'c', saved: null, estimate: 3 }];
  const day = { start: '08:00', finish: '16:30', breakMinutes: 30 };
  const times = [{ taskId: 'b', start: '10:00', finish: '12:00' }];
  expect(fillRows(rows, {}, 0, day, times)).toEqual({ a: 2, b: 2, c: 4 });
  expect(fillRows(rows, { c: 1 }, 1, day, times)).toEqual({ a: 2, b: 2, c: 1 });
  expect(fillRows(rows, { c: 1 }, 1, day, times, true)).toEqual({ a: 2, b: 4, c: 1 });
});

it('finds the last day that was never finished', () => {
  const data = period({ clocks: [clock('2027-01-04', '08:00'), clock(DAY, '08:00')] });
  expect(notFinished(data, 'kit', DAY, [])).toBe('2027-01-04');
  expect(notFinished(data, 'kit', DAY, [waiting({ date: '2027-01-04', finish: '16:00' })])).toBeNull();
});
