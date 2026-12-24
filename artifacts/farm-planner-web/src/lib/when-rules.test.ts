import { describe, expect, it } from 'vitest';
import { shownMonth, whenWarning, withDoBy, withMonth, withPlannedDay, withRepeat, type When } from './when-rules';

const when = (extra: Partial<When> = {}): When => ({ month: '', doBy: '', calendarStart: '', recurrence: 'none', scheduledDates: [], ...extra });

describe('month and do by', () => {
  it('picking a month sets do by to its last day', () => {
    expect(withMonth(when(), '2027-02', true)).toMatchObject({ month: '2027-02', doBy: '2027-02-28' });
    expect(withMonth(when(), '2028-02', true).doBy).toBe('2028-02-29');
  });
  it('keeps a do by that is already in the picked month', () => {
    expect(withMonth(when({ doBy: '2027-02-10' }), '2027-02', true).doBy).toBe('2027-02-10');
  });
  it('moves the do by along when another month is picked, and clears it with the month', () => {
    expect(withMonth(when({ month: '2027-02', doBy: '2027-02-10' }), '2027-03', true).doBy).toBe('2027-03-31');
    expect(withMonth(when({ month: '2027-02', doBy: '2027-02-10' }), '', true)).toMatchObject({ month: '', doBy: '' });
  });
  it('leaves do by alone for the crew and for repeating jobs', () => {
    expect(withMonth(when(), '2027-02', false).doBy).toBe('');
    expect(withMonth(when({ recurrence: 'weekly' }), '2027-02', true).doBy).toBe('');
  });
  it('setting do by sets the month; clearing it keeps the month', () => {
    expect(withDoBy(when({ month: '2027-01' }), '2027-03-12')).toMatchObject({ month: '2027-03', doBy: '2027-03-12' });
    expect(withDoBy(when({ month: '2027-03', doBy: '2027-03-12' }), '')).toMatchObject({ month: '2027-03', doBy: '' });
  });
  it('do by does not change the month of a job with a planned day', () => {
    expect(withDoBy(when({ month: '2027-01', calendarStart: '2027-01-20' }), '2027-02-05')).toMatchObject({ month: '2027-01', doBy: '2027-02-05' });
  });
});

describe('planned day', () => {
  it('sets the month and carries a month-end do by along', () => {
    expect(withPlannedDay(when({ month: '2027-01', doBy: '2027-01-31' }), '2027-02-03', true)).toMatchObject({ month: '2027-02', doBy: '2027-02-28', calendarStart: '2027-02-03' });
  });
  it('leaves a do by set by hand, and warns when the day is after it', () => {
    const next = withPlannedDay(when({ month: '2027-01', doBy: '2027-01-20' }), '2027-02-03', true);
    expect(next.doBy).toBe('2027-01-20');
    expect(whenWarning(next)).toContain('after the Do by date');
    expect(whenWarning(withPlannedDay(when({ doBy: '2027-02-20' }), '2027-02-03', true))).toBe('');
  });
  it('drops the old planned day from the linked days and keeps the others', () => {
    const next = withPlannedDay(when({ calendarStart: '2027-02-03', scheduledDates: ['2027-02-03', '2027-02-05'] }), '2027-02-04', true);
    expect(next.scheduledDates).toEqual(['2027-02-05']);
  });
  it('clearing the day keeps the month', () => {
    expect(withPlannedDay(when({ month: '2027-02', calendarStart: '2027-02-03' }), '', true)).toMatchObject({ month: '2027-02', calendarStart: '' });
  });
  it('the shown month is the planned day\'s month', () => {
    expect(shownMonth(when({ month: '2027-01', calendarStart: '2027-02-03T09:00' }))).toBe('2027-02');
    expect(shownMonth(when({ month: 'autumn' }))).toBe('autumn');
  });
});

it('repeating drops a month-end do by, as it would stop the later rounds, but keeps one set by hand', () => {
  expect(withRepeat(when({ month: '2027-02', doBy: '2027-02-28' }), 'monthly').doBy).toBe('');
  expect(withRepeat(when({ month: '2027-02', doBy: '2027-02-10' }), 'monthly').doBy).toBe('2027-02-10');
  expect(withRepeat(when({ month: '2027-02', doBy: '2027-02-28' }), 'none').doBy).toBe('2027-02-28');
});
