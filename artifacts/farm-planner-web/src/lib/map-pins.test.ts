import { describe, expect, it } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';
import { pinRows, taskPins } from './map-pins';

const task = (id: string, extra: Partial<FarmTask> = {}) => ({ id, task: `Task ${id}`, done: false, latitude: null, longitude: null, ...extra }) as FarmTask;

describe('taskPins', () => {
  it('numbers only the tasks that have coordinates, in the order given', () => {
    const pins = taskPins([
      task('a', { latitude: -41.21, longitude: 172.9 }),
      task('b'),
      task('c', { latitude: -41.211, longitude: 172.901, done: true }),
    ]);
    expect(pins).toEqual([
      { id: 'a', lat: -41.21, lng: 172.9, label: 'Task a', number: 1, done: false, rows: [] },
      { id: 'c', lat: -41.211, lng: 172.901, label: 'Task c', number: 2, done: true, rows: [['Status', 'Done']] },
    ]);
  });

  it('gives a task shown in two groups one pin', () => {
    const a = task('a', { latitude: -41.21, longitude: 172.9 });
    expect(taskPins([a, a])).toHaveLength(1);
  });

  it('ignores half-filled coordinates', () => {
    expect(taskPins([task('a', { latitude: -41.21 })])).toEqual([]);
  });
});

it('tells about the job on its pin: when, who, where and what', () => {
  expect(pinRows(task('a', { scheduledDates: ['2027-01-05', '2027-01-06'], assigneeNames: ['Kit', 'Lou'], location: 'North', workType: 'Fencing' })))
    .toEqual([['When', 'Jan 5 – Jan 6 · 2 days'], ['Who', 'Kit, Lou'], ['Where', 'North'], ['Work', 'Fencing']]);
  expect(pinRows(task('b', { done: true, month: 'March' }))).toEqual([['When', 'March'], ['Status', 'Done']]);
});

it('gives every marker of a job the job\'s number', () => {
  const pins = taskPins([task('a', { latitude: -41.21, longitude: 172.9, markers: [{ id: 'm2', latitude: -41.22, longitude: 172.91 }] }), task('b', { latitude: -41.3, longitude: 172.8 })]);
  expect(pins.map(({ id, lat, number }) => [id, lat, number])).toEqual([['a', -41.21, 1], ['a', -41.22, 1], ['b', -41.3, 2]]);
});
