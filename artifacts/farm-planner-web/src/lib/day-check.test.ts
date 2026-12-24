import { describe, expect, it } from 'vitest';
import type { FarmTask, HoursEntry } from '@workspace/api-client-react';
import { jobsWithoutHours, submittedStates } from './day-check';

const entry = (extra: Partial<HoursEntry>) => ({ memberId: 'kit', taskId: 'a', date: '2026-12-15', hours: 2, ...extra }) as HoursEntry;
const task = (extra: Partial<FarmTask>) => ({ id: 'a', task: 'Mow', assigneeIds: ['kit'], scheduledDates: ['2026-12-15'], calendarStart: '2026-12-15', ...extra }) as FarmTask;
const day = (memberId: string, hours: number, date = '2026-12-15') => ({ memberId, memberName: memberId, date, hours, submittedAt: '' });

it('knows which submitted days still match the hours', () => {
  const states = submittedStates([entry({}), entry({ taskId: 'b', hours: 1.5 }), entry({ memberId: 'lou' })], [day('kit', 3.5), day('lou', 4), day('sam', 0)]);
  expect(states.get('kit|2026-12-15')).toBe('submitted');
  expect(states.get('lou|2026-12-15')).toBe('changed');
  expect(states.get('sam|2026-12-15')).toBe('submitted');
  expect(states.has('kit|2026-12-16')).toBe(false);
});

describe('jobsWithoutHours', () => {
  it('lists my jobs of that day that have none of my hours', () => {
    const tasks = [
      task({}), task({ id: 'b' }), task({ id: 'c', assigneeIds: ['lou'] }), task({ id: 'd', scheduledDates: ['2026-12-16'], calendarStart: '2026-12-16' }),
      task({ id: 'e', skippedReason: 'Rain' }), task({ id: 'f', assigneeIds: [], assigneeId: 'kit' }),
    ];
    const entries = [entry({}), entry({ taskId: 'b', memberId: 'lou' }), entry({ taskId: 'f', date: '2026-12-14' })];
    expect(jobsWithoutHours(tasks, 'kit', '2026-12-15', entries).map((one) => one.id)).toEqual(['b', 'f']);
  });
});
