import { describe, expect, it } from 'vitest';
import { moveInput, movedDates, rainyDaysFrom, sheetDays } from './plan-moves';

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
