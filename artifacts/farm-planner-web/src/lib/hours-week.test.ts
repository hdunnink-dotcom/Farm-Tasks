import { describe, expect, it } from 'vitest';
import type { HoursEntry, HoursEvent } from '@workspace/api-client-react';
import { canEditHours, historyLine, teamWeek, weekDays, weekStart } from './hours-week';

const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow orchard rows', date: '2026-12-14', hours: 2,
  note: '', savedOn: '2026-12-14', changed: false, changedByName: '', category: '', location: '', activity: '', ...extra,
});

describe('weekStart and weekDays', () => {
  it('starts the week on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('lists the seven days', () => {
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  });
});

describe('teamWeek', () => {
  it('gives a row per person with day and week totals, and marks days with late entries', () => {
    const rows = teamWeek([
      entry({ memberId: 'lou', memberName: 'Lou', hours: 1.5 }),
      entry({ hours: 2 }),
      entry({ taskId: 'b', hours: 0.5 }),
      entry({ date: '2026-12-16', hours: 3, savedOn: '2026-12-18' }),
    ], weekDays('2026-12-14'));
    expect(rows.map((row) => row.memberName)).toEqual(['Kit', 'Lou']);
    expect(rows[0].perDay['2026-12-14']).toBe(2.5);
    expect(rows[0].perDay['2026-12-16']).toBe(3);
    expect(rows[0].total).toBe(5.5);
    expect([...rows[0].lateDays]).toEqual(['2026-12-16']);
    expect(rows[1].total).toBe(1.5);
  });
});

describe('historyLine', () => {
  const event = (extra: Partial<HoursEvent>): HoursEvent => ({
    id: 'e1', memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow orchard rows', date: '2026-12-16',
    action: 'changed', oldHours: 2, newHours: 2.5, byId: 'harnold', byName: 'Harnold', at: '2026-12-19T06:42:00.000Z', ...extra,
  });

  it('reads like the Jibble change list, in Auckland time', () => {
    expect(historyLine(event({}))).toBe('Sat 19 Dec 7:42 pm, Harnold changed Kit, Mow orchard rows, Wed 16: 2 h to 2.5 h');
  });

  it('leaves the name out when people change their own hours', () => {
    expect(historyLine(event({ action: 'added', oldHours: null, newHours: 2, byId: 'kit', byName: 'Kit' }))).toBe('Sat 19 Dec 7:42 pm, Kit added Mow orchard rows, Wed 16: 2 h');
    expect(historyLine(event({ action: 'removed', oldHours: 2, newHours: null, byId: 'kit', byName: 'Kit', at: '2026-12-18T20:05:00.000Z' }))).toBe('Sat 19 Dec 9:05 am, Kit removed Mow orchard rows, Wed 16: 2 h');
  });
});

describe('canEditHours', () => {
  it('lets crew fix their own hours for the last 14 days only', () => {
    expect(canEditHours(entry({ date: '2026-12-03' }), { meId: 'kit', isHarnold: false, today: '2026-12-17' })).toBe(true);
    expect(canEditHours(entry({ date: '2026-12-02' }), { meId: 'kit', isHarnold: false, today: '2026-12-17' })).toBe(false);
    expect(canEditHours(entry({ memberId: 'lou' }), { meId: 'kit', isHarnold: false, today: '2026-12-17' })).toBe(false);
  });

  it('lets Harnold fix anyone, any day', () => {
    expect(canEditHours(entry({ memberId: 'lou', date: '2026-10-01' }), { meId: 'harnold', isHarnold: true, today: '2026-12-17' })).toBe(true);
  });
});
