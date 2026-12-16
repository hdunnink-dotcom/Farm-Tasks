import { describe, expect, it } from 'vitest';
import { addDays, dayLabel, filterByPerson, loadText, planColumns, toPlanList, weekStartOf } from './plan-layout';

describe('planColumns', () => {
  it('shows Mon to Fri with Tue to Thu wide', () => {
    const layout = planColumns(1400, false);
    expect(layout.weeks).toBe(1);
    expect(layout.stacked).toBe(false);
    expect(layout.days).toEqual([
      { dow: 1, size: 'narrow' }, { dow: 2, size: 'wide' }, { dow: 3, size: 'wide' }, { dow: 4, size: 'wide' }, { dow: 5, size: 'narrow' },
    ]);
  });

  it('adds the weekend only when asked', () => {
    expect(planColumns(1400, true).days.map((day) => day.dow)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it('stacks the days one under another on a phone', () => {
    expect(planColumns(390, false).stacked).toBe(true);
    expect(planColumns(1400, false).stacked).toBe(false);
  });

  it('shows two weeks on an ultra-wide screen', () => {
    expect(planColumns(2400, false).weeks).toBe(2);
    expect(planColumns(2199, false).weeks).toBe(1);
  });
});

describe('dates', () => {
  it('finds the Monday of the week', () => {
    expect(weekStartOf('2026-12-17')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14');
  });

  it('adds days across a month', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });

  it('labels a day short', () => {
    expect(dayLabel('2026-12-17')).toBe('Thu 17');
  });
});

describe('loadText', () => {
  it('shows hours, and unknown jobs as ?', () => {
    expect(loadText('Otto', { hours: 7, unknown: 0 })).toBe('Otto 7h');
    expect(loadText('Eli', { hours: 3, unknown: 1 })).toBe('Eli 3h + ?');
    expect(loadText('Eli', { hours: 0, unknown: 2 })).toBe('Eli ?');
    expect(loadText('Otto', { hours: 2.5, unknown: 0 })).toBe('Otto 2.5h');
  });
});

const base = { scheduledDates: [] as string[], calendarStart: '', done: false, reviewStatus: 'approved' as const };

describe('toPlanList', () => {
  it('lists open unplanned jobs by do-by, no do-by last', () => {
    const list = toPlanList([
      { ...base, id: 'none', task: 'No deadline', doBy: '' },
      { ...base, id: 'late', task: 'Late', doBy: '2027-01-20' },
      { ...base, id: 'soon', task: 'Soon', doBy: '2026-12-22' },
      { ...base, id: 'planned', task: 'Planned', doBy: '2026-12-20', scheduledDates: ['2026-12-18'] },
      { ...base, id: 'done', task: 'Done', doBy: '2026-12-20', done: true },
      { ...base, id: 'rejected', task: 'Rejected', doBy: '2026-12-20', reviewStatus: 'rejected' as const },
    ]);
    expect(list.map((task) => task.id)).toEqual(['soon', 'late', 'none']);
  });
});

describe('filterByPerson', () => {
  const tasks = [
    { id: 'a', assigneeIds: ['otto'], assigneeId: 'otto' },
    { id: 'b', assigneeIds: ['eli'], assigneeId: 'eli' },
    { id: 'c', assigneeIds: [], assigneeId: 'otto' },
  ];
  it('keeps everyone for all', () => {
    expect(filterByPerson(tasks, 'all').map((task) => task.id)).toEqual(['a', 'b', 'c']);
  });
  it('keeps one person, using the old single assignee too', () => {
    expect(filterByPerson(tasks, 'otto').map((task) => task.id)).toEqual(['a', 'c']);
  });
});
