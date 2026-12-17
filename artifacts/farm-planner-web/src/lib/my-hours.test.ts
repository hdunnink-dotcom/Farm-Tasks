import { afterEach, describe, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';
import { askHoursOnDone, canAddMyHours, hoursDayChoices, hoursMarker, startDayForHours, suggestedHoursFor } from './my-hours';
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

describe('hoursDayChoices', () => {
  it('offers today, yesterday, then back 13 days by name, a day inside the server limit so late sends still land', () => {
    const days = hoursDayChoices('2026-12-17');
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: '2026-12-17', label: 'Today' });
    expect(days[1]).toEqual({ date: '2026-12-16', label: 'Yesterday' });
    expect(days[2]).toEqual({ date: '2026-12-15', label: 'Tue 15 Dec' });
    expect(days[13]).toEqual({ date: '2026-12-04', label: 'Fri 4 Dec' });
  });

  it('crosses a month end', () => {
    expect(hoursDayChoices('2027-01-01')[2]).toEqual({ date: '2026-12-30', label: 'Wed 30 Dec' });
  });
});

describe('startDayForHours', () => {
  it('starts Done on today', () => {
    expect(startDayForHours(testJob('a', { scheduledDates: ['2026-12-15'] }), 'done', '2026-12-17')).toBe('2026-12-17');
  });

  it('starts Add my hours on the planned day when it is in range', () => {
    expect(startDayForHours(testJob('a', { scheduledDates: ['2026-12-10', '2026-12-15', '2026-12-19'] }), 'hours', '2026-12-17')).toBe('2026-12-15');
  });

  it('starts on today when the planned day is too old or still to come', () => {
    expect(startDayForHours(testJob('a', { scheduledDates: ['2026-11-01'] }), 'hours', '2026-12-17')).toBe('2026-12-17');
    expect(startDayForHours(testJob('a', { scheduledDates: ['2026-12-19'] }), 'hours', '2026-12-17')).toBe('2026-12-17');
  });
});

describe('hoursMarker', () => {
  const entry = { memberId: 'k', memberName: 'Kit', date: '2026-12-17', hours: 2 };
  it('says nothing for hours saved on the day worked', () => {
    expect(hoursMarker({ ...entry, savedOn: '2026-12-17', changed: true, changedByName: '' })).toBe('');
    expect(hoursMarker(entry)).toBe('');
  });

  it('marks hours added or changed on a later day', () => {
    expect(hoursMarker({ ...entry, savedOn: '2026-12-18', changed: false, changedByName: '' })).toBe('added Fri 18');
    expect(hoursMarker({ ...entry, savedOn: '2026-12-19', changed: true, changedByName: '' })).toBe('changed Sat 19');
  });

  it('names Harnold when he changed someone else\'s hours', () => {
    expect(hoursMarker({ ...entry, savedOn: '2026-12-17', changed: true, changedByName: 'Harnold' })).toBe('changed by Harnold');
    expect(hoursMarker({ ...entry, savedOn: '2026-12-19', changed: true, changedByName: 'Harnold' })).toBe('changed by Harnold Sat 19');
  });
});
