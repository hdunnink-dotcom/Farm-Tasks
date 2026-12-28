import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayView } from './day-view';
import { testJob } from './plan-test-data';

const THU = '2026-12-17';
const tasks = [
  testJob('a', { task: 'First', scheduledDates: [THU], dayOrder: { [THU]: 1 } } as never),
  testJob('b', { task: 'Second', scheduledDates: [THU], dayOrder: { [THU]: 2 } } as never),
  testJob('c', { task: 'Third', scheduledDates: [THU], dayOrder: { [THU]: 3 } } as never),
  testJob('d', { task: 'Friday job', scheduledDates: ['2026-12-18'] }),
];

describe('DayView', () => {
  afterEach(cleanup);

  it('lists one day in order with the pinned job on top', () => {
    render(<DayView date={THU} tasks={tasks} pinnedTaskId="c" onOpen={vi.fn()} onDate={vi.fn()} today="2026-12-16" />);
    const rows = screen.getAllByTestId(/^plan-job-/).map((row) => row.getAttribute('data-testid'));
    expect(rows).toEqual(['plan-job-c', 'plan-job-a', 'plan-job-b']);
    expect(screen.getByTestId('plan-job-c').textContent).toContain('On it');
    expect(screen.getByRole('heading').textContent).toBe('Thu 17 Dec');
  });

  it('opens a job and steps between days', () => {
    const onOpen = vi.fn();
    const onDate = vi.fn();
    render(<DayView date={THU} tasks={tasks} onOpen={onOpen} onDate={onDate} today="2026-12-16" />);
    fireEvent.click(screen.getByTestId('plan-job-b'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }), THU);
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(onDate).toHaveBeenCalledWith('2026-12-18');
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onDate).toHaveBeenCalledWith('2026-12-16');
  });

  it('says when a day is free', () => {
    render(<DayView date="2026-12-19" tasks={tasks} onOpen={vi.fn()} onDate={vi.fn()} today="2026-12-16" />);
    expect(screen.getByText('Nothing on this day.')).toBeTruthy();
  });

  it('says when it is a public holiday', () => {
    const { rerender } = render(<DayView date="2027-02-08" tasks={tasks} onOpen={vi.fn()} onDate={vi.fn()} today="2026-12-16" />);
    expect(screen.getByTestId('public-holiday').textContent).toBe('Waitangi Day');
    rerender(<DayView date={THU} tasks={tasks} onOpen={vi.fn()} onDate={vi.fn()} today="2026-12-16" />);
    expect(screen.queryByTestId('public-holiday')).toBeNull();
  });
});
