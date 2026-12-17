import { describe, expect, it } from 'vitest';
import type { HoursEntry } from '@workspace/api-client-react';
import {
  UNALLOCATED, categoryTotals, dayTotals, payRef, periodLabel, periodRange, personSummaries, printHours, shiftPeriod, timesheetRows, workBreakdown,
} from './hours-summary';

const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow rows', date: '2026-12-14', hours: 2,
  note: '', savedOn: '2026-12-14', changed: false, changedByName: '', category: 'Orchard', location: '', activity: '', ...extra,
});

describe('periods', () => {
  it('gives the month range and label, for 28, 30 and 31 day months', () => {
    expect(periodRange('month', '2027-02-10')).toMatchObject({ from: '2027-02-01', to: '2027-02-28' });
    expect(periodRange('month', '2027-02-10').days).toHaveLength(28);
    expect(periodRange('month', '2026-11-30').days).toHaveLength(30);
    expect(periodRange('month', '2026-12-17').days).toHaveLength(31);
    expect(periodLabel('month', '2026-12-01')).toBe('December 2026');
  });

  it('steps months across the new year, and weeks by seven days', () => {
    expect(shiftPeriod('month', '2026-12-01', 1)).toBe('2027-01-01');
    expect(shiftPeriod('month', '2027-01-01', -1)).toBe('2026-12-01');
    expect(shiftPeriod('week', '2026-12-14', 1)).toBe('2026-12-21');
    expect(periodRange('week', '2026-12-17')).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
    expect(periodLabel('week', '2026-12-14')).toBe('Mon 14 Dec to Sun 20 Dec');
  });
});

describe('workBreakdown', () => {
  it('groups hours by work type then job, biggest first, with per person totals', () => {
    const groups = workBreakdown([
      entry({ taskId: 'a', location: 'Apple block', hours: 2 }),
      entry({ taskId: 'a', location: 'Apple block', memberId: 'lou', memberName: 'Lou', hours: 3 }),
      entry({ taskId: 'b', taskTitle: 'Fence fix', category: 'Maintenance', hours: 6 }),
      entry({ taskId: 'c', taskTitle: 'Thin fruit', hours: 0.5 }),
    ]);
    expect(groups.map((g) => [g.category, g.total])).toEqual([['Maintenance', 6], ['Orchard', 5.5]]);
    expect(groups[1].jobs.map((j) => [j.taskId, j.total])).toEqual([['a', 5], ['c', 0.5]]);
    expect(groups[1].perMember).toEqual({ kit: 2.5, lou: 3 });
    expect(groups[1].jobs[0]).toMatchObject({ title: 'Mow rows', location: 'Apple block', perMember: { kit: 2, lou: 3 } });
  });

  it('puts hours with no work type under Unallocated', () => {
    const groups = workBreakdown([entry({ taskId: 'gone', taskTitle: 'Old job', category: '', hours: 1 })]);
    expect(groups).toEqual([expect.objectContaining({ category: UNALLOCATED, total: 1 })]);
    expect(groups[0].jobs[0].title).toBe('Old job');
  });

  it('shows a renamed job once, with the newest title', () => {
    const groups = workBreakdown([
      entry({ taskTitle: 'Mow orchard rows', date: '2026-12-16' }),
      entry({ taskTitle: 'Mow', date: '2026-12-14' }),
    ]);
    expect(groups[0].jobs).toHaveLength(1);
    expect(groups[0].jobs[0].title).toBe('Mow orchard rows');
  });
});

describe('totals', () => {
  it('totals each day and each person, counting days worked', () => {
    const list = [
      entry({ date: '2026-12-14', hours: 2 }),
      entry({ date: '2026-12-14', taskId: 'b', hours: 1 }),
      entry({ date: '2026-12-15', memberId: 'lou', memberName: 'Lou', hours: 4 }),
    ];
    expect(dayTotals(list, ['2026-12-14', '2026-12-15', '2026-12-16'])).toEqual({ '2026-12-14': 3, '2026-12-15': 4, '2026-12-16': 0 });
    expect(personSummaries(list)).toEqual([
      { memberId: 'kit', memberName: 'Kit', total: 3, days: 1 },
      { memberId: 'lou', memberName: 'Lou', total: 4, days: 1 },
    ]);
  });
});

describe('timesheets', () => {
  it("builds a person's timesheet rows and category totals", () => {
    const list = [
      entry({ date: '2026-09-02', taskId: 'a', hours: 2 }),
      entry({ date: '2026-09-02', taskId: 'other-admin-general-admin', taskTitle: 'Admin: General admin', category: 'Admin', activity: 'General admin', hours: 1, note: 'Reply emails' }),
      entry({ date: '2026-09-01', taskId: 'gone', taskTitle: 'Old job', category: '', hours: 0.5 }),
      entry({ memberId: 'lou', memberName: 'Lou', date: '2026-09-01' }),
    ];
    const rows = timesheetRows(list, 'kit');
    expect(rows).toEqual([
      { date: '2026-09-01', category: 'Unallocated', activity: '', job: 'Old job', hours: 0.5, note: '' },
      { date: '2026-09-02', category: 'Admin', activity: 'General admin', job: '', hours: 1, note: 'Reply emails' },
      { date: '2026-09-02', category: 'Orchard', activity: '', job: 'Mow rows', hours: 2, note: '' },
    ]);
    expect(categoryTotals(rows)).toEqual([
      { category: 'Admin', hours: 1 },
      { category: 'Orchard', hours: 2 },
      { category: 'Unallocated', hours: 0.5 },
    ]);
  });

  it('formats print hours and the pay ref', () => {
    expect(printHours(8)).toBe('8.00');
    expect(printHours(137.25)).toBe('137.25');
    expect(printHours(0.1 + 0.2)).toBe('0.25');
    expect(payRef('2026-09-01')).toBe('PAY-SEP-2026');
  });
});
