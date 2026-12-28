import { describe, expect, it } from 'vitest';
import { moveInput, movedDates, rainyDaysFrom, sheetDays } from './plan-moves';
import { cardFromDate, copyInput } from './plan-moves';

describe('movedDates', () => {
  it('moves one day of a linked job and keeps the other', () => {
    expect(movedDates({ scheduledDates: ['2026-12-16', '2026-12-17'], calendarStart: '2026-12-16' }, '2026-12-17', '2026-12-18'))
      .toEqual(['2026-12-16', '2026-12-18']);
  });

  it('puts an unplanned job on the day', () => {
    expect(movedDates({ scheduledDates: [], calendarStart: '' }, null, '2026-12-18')).toEqual(['2026-12-18']);
  });

  it('moves a job known only by its start', () => {
    expect(movedDates({ scheduledDates: [], calendarStart: '2026-12-17T13:00' }, '2026-12-17', '2026-12-18')).toEqual(['2026-12-18']);
  });

  it('does not double up when dropped on a day the job already has', () => {
    expect(movedDates({ scheduledDates: ['2026-12-16', '2026-12-17'], calendarStart: '' }, '2026-12-17', '2026-12-16')).toEqual(['2026-12-16', '2026-12-17']);
  });
});

describe('moveInput', () => {
  it('sends the title, the days and the first day as the start', () => {
    expect(moveInput({ task: 'Mulch' }, ['2026-12-18', '2026-12-22'])).toEqual({ task: 'Mulch', scheduledDates: ['2026-12-18', '2026-12-22'], calendarStart: '2026-12-18' });
  });
});

describe('sheetDays', () => {
  it('gives this week and next week from Monday', () => {
    const days = sheetDays('2026-12-16');
    expect(days[0]).toBe('2026-12-14');
    expect(days).toHaveLength(14);
    expect(days[13]).toBe('2026-12-27');
  });
});

describe('rainyDaysFrom', () => {
  it('counts 2 mm or more as a rain day', () => {
    expect(rainyDaysFrom({ days: [{ date: '2026-12-17', totalRainMm: 1.9 }, { date: '2026-12-18', totalRainMm: 2 }] })).toEqual(['2026-12-18']);
    expect(rainyDaysFrom(undefined)).toEqual([]);
  });
});

describe('copyInput', () => {
  it('makes a fresh job on the picked day with its steps undone', () => {
    const source = {
      task: 'Mulch young trees', group: 'Plantings', urgency: 'Medium', month: 'December', location: 'Swale', notes: 'Use the old hay',
      link: '', atlasLink: '', subtasks: [{ id: 's1', title: 'Load trailer', done: true }], assigneeId: 'w1', assigneeName: 'Sam',
      assigneeIds: ['w1'], assigneeNames: ['Sam'], scheduledDates: ['2026-12-15', '2026-12-16'], calendarStart: '2026-12-15',
      estimatedHours: 3, weatherNeed: 'dry', placeIds: ['p1'], markers: [{ id: 'm2', latitude: -41.2, longitude: 172.9 }], managerNotes: 'From the list', dayOrder: { '2026-12-15': 1 }, done: true,
    };
    const input = copyInput(source as never, '2026-12-22');
    expect(input).toMatchObject({ task: 'Mulch young trees', notes: 'Use the old hay', done: false, scheduledDates: ['2026-12-22'], calendarStart: '2026-12-22', assigneeIds: ['w1'], estimatedHours: 3, weatherNeed: 'dry', placeIds: ['p1'], markers: [{ id: 'm2' }], managerNotes: 'From the list' });
    expect(input.subtasks).toEqual([{ id: 's1', title: 'Load trailer', done: false }]);
    expect(input).not.toHaveProperty('dayOrder');
    expect(input).not.toHaveProperty('id');
  });
});

describe('moving a job opened without a day', () => {
  it('moves a one-day job instead of adding a day', () => {
    expect(movedDates({ scheduledDates: ['2026-12-15'], calendarStart: '2026-12-15' }, null, '2026-12-16')).toEqual(['2026-12-16']);
  });

  it('picks today when the job is on today, else its first day', () => {
    const linked = { scheduledDates: ['2026-12-15', '2026-12-17'], calendarStart: '2026-12-15' };
    expect(cardFromDate(linked, '2026-12-17')).toBe('2026-12-17');
    expect(cardFromDate(linked, '2026-12-16')).toBe('2026-12-15');
    expect(cardFromDate({ scheduledDates: [], calendarStart: '' }, '2026-12-16')).toBeNull();
  });
});
