import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MonthGrid } from './month-grid';
import { testJob } from './plan-test-data';

const tasks = [
  testJob('a', { scheduledDates: ['2026-12-17'] }),
  testJob('b', { scheduledDates: ['2026-12-17', '2026-12-18'] }),
  testJob('c', { scheduledDates: ['2026-12-17'], done: true }),
  testJob('s', { scheduledDates: ['2026-12-17'], done: true, skippedReason: 'Not needed' } as never),
  testJob('r', { scheduledDates: ['2026-12-17'], reviewStatus: 'rejected' } as never),
  testJob('j', { scheduledDates: ['2027-01-05'] }),
];

describe('MonthGrid', () => {
  afterEach(cleanup);

  it('shows the month from Monday with job counts per day', () => {
    render(<MonthGrid month="2026-12" tasks={tasks} today="2026-12-16" onPickDay={vi.fn()} onMonth={vi.fn()} />);
    expect(screen.getByRole('heading').textContent).toBe('December 2026');
    const cells = screen.getAllByTestId(/^month-day-/);
    expect(cells[0].getAttribute('data-testid')).toBe('month-day-2026-11-30');
    expect(screen.getByTestId('month-day-2026-12-17').textContent).toContain('2 jobs');
    expect(screen.getByTestId('month-day-2026-12-17').textContent).toContain('1 done');
    expect(screen.getByTestId('month-day-2026-12-18').textContent).toContain('1 job');
    expect(screen.getByTestId('month-day-2026-12-16').getAttribute('aria-current')).toBe('date');
  });

  it('opens a day on tap and steps months', () => {
    const onPickDay = vi.fn();
    const onMonth = vi.fn();
    render(<MonthGrid month="2026-12" tasks={tasks} today="2026-12-16" onPickDay={onPickDay} onMonth={onMonth} />);
    fireEvent.click(screen.getByTestId('month-day-2026-12-18'));
    expect(onPickDay).toHaveBeenCalledWith('2026-12-18');
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(onMonth).toHaveBeenCalledWith('2027-01');
  });

  it('names the public holidays on their day, and lists them under the month', () => {
    render(<MonthGrid month="2026-12" tasks={tasks} today="2026-12-16" onPickDay={vi.fn()} onMonth={vi.fn()} />);
    expect(screen.getByTestId('month-day-2026-12-25').textContent).toContain('Christmas Day');
    // Boxing Day is a Saturday, so it is kept on the Monday.
    expect(screen.getByTestId('month-day-2026-12-28').textContent).toContain('Boxing Day');
    expect(screen.getByTestId('month-holidays').textContent).toBe('Fri 25Christmas DayMon 28Boxing Day');
  });

  it('has no list in a month without public holidays', () => {
    render(<MonthGrid month="2026-11" tasks={[]} today="2026-12-16" onPickDay={vi.fn()} onMonth={vi.fn()} />);
    expect(screen.queryByTestId('month-holidays')).toBeNull();
  });
});
