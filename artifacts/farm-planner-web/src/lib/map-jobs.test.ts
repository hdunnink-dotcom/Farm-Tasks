import { describe, expect, it } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';
import { mapJobs, isRegularJob, movedJobs, printedMap, spotPins } from './map-jobs';

const at = (id: string, over = {}) => testJob(id, { latitude: -41.21, longitude: 172.9, ...over });
const ids = (jobs: Array<{ id: string }>) => jobs.map((job) => job.id).join(' ');

describe('jobs on the map page', () => {
  // A Thursday.
  const today = '2026-12-24';
  const jobs = [
    at('now', { scheduledDates: ['2026-12-23', today] }), at('sunday', { scheduledDates: ['2026-12-27'] }), at('monday', { scheduledDates: ['2026-12-28'] }),
    at('late', { scheduledDates: ['2026-12-01'] }), at('no-day', { scheduledDates: [], calendarStart: '' }), at('done', { scheduledDates: [today], done: true }),
  ];
  it('shows today, this week up to Sunday, or everything still open', () => {
    expect(ids(mapJobs(jobs, 'today', today))).toBe('now');
    expect(ids(mapJobs(jobs, 'week', today))).toBe('now sunday');
    expect(ids(mapJobs(jobs, 'open', today))).toBe('now sunday monday late no-day');
    expect(mapJobs(jobs, 'none', today)).toEqual([]);
  });

  it('looks further ahead: this month, 3 months, half a year or a year', () => {
    const ahead = [
      at('early', { scheduledDates: ['2026-12-01'] }), at('month', { scheduledDates: ['2026-12-31'] }), at('three', { scheduledDates: ['2027-03-24'] }),
      at('half', { scheduledDates: ['2027-03-25'] }), at('year', { scheduledDates: ['2027-12-24'] }), at('later', { scheduledDates: ['2027-12-25'] }),
    ];
    expect(ids(mapJobs(ahead, 'month', today))).toBe('early month');
    expect(ids(mapJobs(ahead, 'months3', today))).toBe('month three');
    expect(ids(mapJobs(ahead, 'months6', today))).toBe('month three half');
    expect(ids(mapJobs(ahead, 'year', today))).toBe('month three half year');
    // Half a year from 31 August ends on the last day of February.
    expect(ids(mapJobs([at('in', { scheduledDates: ['2027-02-28'] }), at('out', { scheduledDates: ['2027-03-01'] })], 'months6', '2026-08-31'))).toBe('in');
  });

  it('shows next month from its first to its last day, over new year too', () => {
    const jobs = [at('this', { scheduledDates: ['2026-12-31'] }), at('first', { scheduledDates: ['2027-01-01'] }), at('last', { scheduledDates: ['2027-01-31'] }), at('after', { scheduledDates: ['2027-02-01'] })];
    expect(ids(mapJobs(jobs, 'nextMonth', '2026-12-31'))).toBe('first last');
    expect(ids(mapJobs(jobs, 'nextMonth', '2027-01-31'))).toBe('after');
  });

  it('puts jobs on the same spot under one pin that says how many', () => {
    const pins = spotPins([at('a', { task: 'Mow' }), at('b', { task: 'Prune' }), at('c', { latitude: -41.2 }), at('d', { latitude: null })]);
    expect(pins.map(({ id, number, label }) => ({ id, number, label }))).toEqual([{ id: 'a', number: 2, label: '2 jobs here' }, { id: 'c', number: 1, label: expect.any(String) }]);
    expect(pins[0]!.jobs!.map((job) => job.title)).toEqual(['Mow', 'Prune']);
  });

  it('moves every job on a pin, and only the marker that stood there', () => {
    const jobs = [at('a', { markers: [{ id: 'm2', latitude: -41.3, longitude: 172.8 }] }), at('b', { latitude: -41.3, longitude: 172.8 }), at('c', { latitude: -41.4 })];
    const shared = spotPins(jobs)[1]!.id;
    const moved = movedJobs(jobs, { [shared]: { latitude: -41.35, longitude: 172.85 } }, 'now');
    expect(moved.map(({ task, spots }) => [task.id, spots.latitude, spots.markers.map((marker) => marker.latitude).join()])).toEqual([['a', -41.21, '-41.35'], ['b', -41.35, '']]);
    expect(movedJobs(jobs, {}, 'now')).toEqual([]);
  });

  it('shows every marker of a job, each pin with its own id', () => {
    const pins = spotPins([at('a', { markers: [{ id: 'm2', latitude: -41.3, longitude: 172.8 }] }), at('b', { latitude: -41.3, longitude: 172.8 })]);
    expect(pins.map(({ lat, number, jobs }) => [lat, number, jobs!.map((job) => job.id).join()])).toEqual([[-41.21, 1, 'a'], [-41.3, 2, 'a,b']]);
    expect(new Set(pins.map(({ id }) => id)).size).toBe(2);
  });

  it('knows the regular jobs: the orchard programme and what comes back often', () => {
    const regular = (extra: Parameters<typeof testJob>[1]) => isRegularJob(testJob('a', extra));
    expect(regular({ workType: 'Spraying' })).toBe(true);
    expect(regular({ workType: 'Mowing and mulching', calendarEventId: 'e1' })).toBe(true);
    expect(regular({ workType: 'Scouting and monitoring', calendarEventId: 'e1', task: 'Weekly scout' })).toBe(true);
    expect(regular({ group: 'Gullies & Natives', recurrence: 'monthly' })).toBe(true);
    expect(regular({ group: 'Gullies & Natives', repeatWeekly: true })).toBe(true);
    // Once a year, or once, needs somebody's attention.
    expect(regular({ workType: 'Mowing and mulching' })).toBe(false);
    expect(regular({ workType: 'Pruning', calendarEventId: 'e1' })).toBe(false);
    expect(regular({ workType: 'Scouting and monitoring', calendarEventId: 'e1', task: 'PEARS - Take soil test' })).toBe(false);
    expect(regular({ workType: 'Scouting and monitoring', calendarEventId: 'e1', task: 'Leaf tissue test, pears' })).toBe(false);
    expect(regular({ group: 'Property & Grounds', recurrence: 'yearly' })).toBe(false);
    expect(regular({ group: 'Gullies & Natives', workType: 'Spraying' })).toBe(false);
  });

  it('numbers the spots on a printed map by day, and says at which numbers a job is', () => {
    const jobs = [
      at('later', { scheduledDates: ['2027-01-09'], latitude: -41.3 }), at('none', { scheduledDates: [], calendarStart: '', latitude: -41.5 }),
      at('first', { scheduledDates: ['2026-12-20', '2027-01-02'], markers: [{ id: 'm2', latitude: -41.3, longitude: 172.8 }] }), at('same', { scheduledDates: ['2027-01-05'] }), at('outside', { latitude: -41.9 }), at('nowhere', { latitude: null }),
      at('at-first-too', { scheduledDates: ['2027-01-09'], latitude: -41.3, longitude: 172.8 }),
    ];
    const printed = printedMap(jobs, today, ({ latitude }) => latitude > -41.8);
    expect(printed.spots.map(({ number, latitude }) => [number, latitude])).toEqual([[1, -41.21], [2, -41.3], [3, -41.3], [4, -41.5]]);
    expect(printed.jobs.map(({ task, numbers }) => [task.id, numbers.join()])).toEqual([['first', '1,2'], ['same', '1'], ['at-first-too', '2'], ['later', '3'], ['none', '4']]);
  });
});
