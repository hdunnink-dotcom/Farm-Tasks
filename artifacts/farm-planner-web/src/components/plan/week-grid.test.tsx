import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { WeekGrid } from './week-grid';
import { planColumns } from '@/lib/plan-layout';
import { testJob } from './plan-test-data';

const people = { kit: 'Kit', lou: 'Lou' };
const THU = '2026-12-17';

function renderGrid(tasks = [
  testJob('late', { scheduledDates: [THU], calendarStart: `${THU}T15:00`, estimatedHours: 4 }),
  testJob('second', { scheduledDates: [THU], dayOrder: { [THU]: 2 }, estimatedHours: 3 }),
  testJob('first', { scheduledDates: [THU], dayOrder: { [THU]: 1 }, assigneeIds: ['lou'], assigneeId: 'lou', assigneeNames: ['Lou'] }),
], onOpen = vi.fn()) {
  render(<WeekGrid weekStart="2026-12-14" columns={planColumns(1400, false)} tasks={tasks} people={people} today="2026-12-16" onOpen={onOpen} />);
  return onOpen;
}

describe('WeekGrid', () => {
  afterEach(cleanup);

  it('shows the jobs of a day in order with numbers', () => {
    renderGrid();
    const day = screen.getByTestId(`plan-day-${THU}`);
    const rows = within(day).getAllByTestId(/^plan-job-/);
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(['plan-job-first', 'plan-job-second', 'plan-job-late']);
    expect(rows.map((row) => within(row).getByTestId('plan-order').textContent)).toEqual(['1', '2', '3']);
  });

  it('shows the hours line per person, with ? for jobs with no estimate', () => {
    renderGrid();
    const line = within(screen.getByTestId(`plan-day-${THU}`)).getByTestId('plan-load');
    expect(line.textContent).toContain('Kit 7h');
    expect(line.textContent).toContain('Lou ?');
  });

  it('marks Tue to Thu wide and greys past days', () => {
    renderGrid();
    expect(screen.getByTestId('plan-day-2026-12-16').getAttribute('data-size')).toBe('wide');
    expect(screen.getByTestId('plan-day-2026-12-14').getAttribute('data-size')).toBe('narrow');
    expect(screen.getByTestId('plan-day-2026-12-15').getAttribute('data-past')).toBe('true');
    expect(screen.getByTestId('plan-day-2026-12-16').getAttribute('data-past')).toBe('false');
  });

  it('shows Moved by and Waiting for Harnold', () => {
    renderGrid([
      testJob('moved', { scheduledDates: [THU], pendingMove: { id: 'm', taskId: 'moved', taskTitle: 'x', movedById: 'kit', movedByName: 'Kit', fromDates: [], toDates: [THU], kind: 'move', note: '', workedDay: '', createdAt: '', seenAt: null, undoneAt: null } }),
      testJob('wait', { scheduledDates: [THU], reviewStatus: 'pending' }),
    ]);
    expect(screen.getByTestId('plan-job-moved').textContent).toContain('Moved by Kit');
    expect(screen.getByTestId('plan-job-wait').textContent).toContain('Waiting for Harnold');
  });

  it('opens a job when tapped', () => {
    const onOpen = renderGrid();
    fireEvent.click(screen.getByTestId('plan-job-first'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'first' }), THU);
  });

  it('shows two weeks when the layout asks for it', () => {
    render(<WeekGrid weekStart="2026-12-14" columns={planColumns(2400, false)} tasks={[]} people={people} today="2026-12-16" onOpen={vi.fn()} />);
    expect(screen.getByTestId('plan-day-2026-12-25')).toBeTruthy();
  });

  it('stacks the days on a phone', () => {
    render(<WeekGrid weekStart="2026-12-14" columns={planColumns(390, false)} tasks={[]} people={people} today="2026-12-16" onOpen={vi.fn()} />);
    expect(screen.getByTestId('plan-week-2026-12-14').getAttribute('data-layout')).toBe('stacked');
  });

  it('names a public holiday on its day only', () => {
    render(<WeekGrid weekStart="2027-02-08" columns={planColumns(1400, false)} tasks={[]} people={people} today="2026-12-16" onOpen={vi.fn()} />);
    expect(within(screen.getByTestId('plan-day-2027-02-08')).getByTestId('public-holiday').textContent).toBe('Waitangi Day');
    expect(screen.getAllByTestId('public-holiday')).toHaveLength(1);
  });
});
