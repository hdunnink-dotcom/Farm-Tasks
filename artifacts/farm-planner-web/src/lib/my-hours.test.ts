import { afterEach, describe, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';
import { askHoursOnDone, canAddMyHours, suggestedHoursFor } from './my-hours';
import { rememberStart } from './job-start';

afterEach(() => localStorage.clear());

const NOW = Date.parse('2026-12-17T03:00:00.000Z');
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

describe('suggestedHoursFor', () => {
  it('uses my pin start when I am pinned on this job', () => {
    const pin = { taskId: 'a', pinnedAt: hoursAgo(2.1) };
    expect(suggestedHoursFor('a', pin, NOW)).toBe(2);
  });

  it('falls back to the Doing it now start when the pin is on another job', () => {
    rememberStart('a', NOW - 90 * 60_000);
    expect(suggestedHoursFor('a', { taskId: 'b', pinnedAt: hoursAgo(5) }, NOW)).toBe(1.5);
  });

  it('suggests nothing when there is no start', () => {
    expect(suggestedHoursFor('a', undefined, NOW)).toBeNull();
  });
});

describe('canAddMyHours', () => {
  const done = (extra = {}) => testJob('a', { done: true, assigneeIds: ['me'], assigneeId: 'me', ...extra });

  it('is true on a done job I am on with no hours of mine', () => {
    expect(canAddMyHours(done(), 'me')).toBe(true);
  });

  it('is true for the person who added the job', () => {
    expect(canAddMyHours(done({ assigneeIds: ['other'], assigneeId: 'other', submittedById: 'me' }), 'me')).toBe(true);
  });

  it('is false when the job is open, skipped, not mine, or already has my hours', () => {
    expect(canAddMyHours(done({ done: false }), 'me')).toBe(false);
    expect(canAddMyHours(done({ skippedReason: 'Rained out' }), 'me')).toBe(false);
    expect(canAddMyHours(done({ assigneeIds: ['other'], assigneeId: 'other' }), 'me')).toBe(false);
    expect(canAddMyHours(done({ workedHours: [{ memberId: 'me', memberName: 'Kit', date: '2026-12-17', hours: 1 }] }), 'me')).toBe(false);
  });
});

describe('askHoursOnDone', () => {
  it('opens the hours sheet instead of saving a plain Done', async () => {
    const save = vi.fn(async (task: unknown) => task);
    const ask = vi.fn();
    const job = testJob('a');
    const wrapped = askHoursOnDone(save, ask);
    await expect(wrapped(job, { task: job.task, done: true })).resolves.toBe(job);
    expect(ask).toHaveBeenCalledWith(job);
    expect(save).not.toHaveBeenCalled();
  });

  it('saves every other change as before', async () => {
    const save = vi.fn(async (task: unknown) => task);
    const ask = vi.fn();
    const job = testJob('a');
    const wrapped = askHoursOnDone(save, ask);
    await wrapped(job, { task: job.task, done: false });
    await wrapped(job, { task: job.task, done: true, urgency: 'High' });
    await wrapped(undefined, { task: 'New', done: true });
    await wrapped(testJob('b', { done: true }), { task: 'b', done: true });
    expect(ask).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(4);
  });
});
