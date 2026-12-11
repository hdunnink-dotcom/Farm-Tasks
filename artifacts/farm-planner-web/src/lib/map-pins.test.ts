import { describe, expect, it } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';
import { taskPins } from './map-pins';

const task = (id: string, extra: Partial<FarmTask> = {}) => ({ id, task: `Task ${id}`, done: false, latitude: null, longitude: null, ...extra }) as FarmTask;

describe('taskPins', () => {
  it('numbers only the tasks that have coordinates, in the order given', () => {
    const pins = taskPins([
      task('a', { latitude: -41.21, longitude: 172.9 }),
      task('b'),
      task('c', { latitude: -41.211, longitude: 172.901, done: true }),
    ]);
    expect(pins).toEqual([
      { id: 'a', lat: -41.21, lng: 172.9, label: 'Task a', number: 1, done: false },
      { id: 'c', lat: -41.211, lng: 172.901, label: 'Task c', number: 2, done: true },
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
