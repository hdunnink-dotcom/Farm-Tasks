import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { HoursEntry } from '@workspace/api-client-react';
import { HoursWide } from './hours-wide';

afterEach(cleanup);

const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow rows', date: '2026-12-14', hours: 2,
  note: '', savedOn: '2026-12-14', changed: false, changedByName: '', category: 'Orchard', location: 'Apple block', activity: '', ...extra,
});
const entries = [
  entry({}),
  entry({ taskId: 'b', taskTitle: 'Fence fix', category: 'Maintenance', location: '', date: '2026-12-16', hours: 6, savedOn: '2026-12-16' }),
  entry({ memberId: 'lou', memberName: 'Lou', hours: 3 }),
];

function renderWide(extra: Partial<Parameters<typeof HoursWide>[0]> = {}) {
  const props = {
    meId: 'harnold', today: '2026-12-17', mode: 'month' as const, start: '2026-12-01', entries, history: [],
    onMode: vi.fn(), onPeriod: vi.fn(), onEdit: vi.fn().mockResolvedValue(undefined), onPrint: vi.fn(), ...extra,
  };
  render(<HoursWide {...props} />);
  return props;
}

describe('HoursWide', () => {
  it('month view shows every day of December and the totals', () => {
    renderWide();
    const grid = screen.getByTestId('wide-grid');
    expect(within(grid).getAllByRole('columnheader').filter((th) => th.dataset.day)).toHaveLength(31);
    expect(screen.getByTestId('wide-row-total-kit').textContent).toContain('8');
    expect(screen.getByTestId('wide-day-total-2026-12-14').textContent).toContain('5');
    expect(screen.getByTestId('summary-total').textContent).toContain('11 h');
    expect(screen.getByTestId('summary-person-kit').textContent).toContain('8 h');
    expect(screen.getByTestId('summary-person-kit').textContent).toContain('2 days');
    expect(screen.getByTestId('summary-type-Orchard').textContent).toContain('5 h');
    expect(screen.getByText('December 2026')).toBeTruthy();
  });

  it('week view shows seven days', () => {
    renderWide({ mode: 'week', start: '2026-12-14' });
    const grid = screen.getByTestId('wide-grid');
    expect(within(grid).getAllByRole('columnheader').filter((th) => th.dataset.day)).toHaveLength(7);
    expect(screen.getByText('Mon 14 Dec to Sun 20 Dec')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Print timesheets' })).toBeNull();
  });

  it('breaks the work down by work type and job, per person', () => {
    renderWide();
    const table = screen.getByTestId('work-breakdown');
    const order = within(table).getAllByTestId(/^type-row-/).map((row) => row.dataset.testid);
    expect(order).toEqual(['type-row-Maintenance', 'type-row-Orchard']);
    expect(screen.getByTestId('job-row-a').textContent).toContain('Mow rows');
    expect(screen.getByTestId('job-row-a').textContent).toContain('Apple block');
    expect(screen.getByTestId('job-cell-a-lou').textContent).toContain('3');
    expect(screen.getByTestId('job-cell-b-lou').textContent).toBe('');
  });

  it('clicking a name shows their days with Change, a month total and a print button', () => {
    const props = renderWide();
    expect(screen.getByText('Click a name to see their days and change hours.')).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('wide-row-kit')).getByRole('button', { name: 'Kit' }));
    expect(screen.getByTestId('hours-week-total').textContent).toContain('Month total: 8 h');
    expect(screen.getAllByRole('button', { name: /^Change/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: "Print Kit's timesheet" }));
    expect(props.onPrint).toHaveBeenCalledWith('kit');
    fireEvent.click(within(screen.getByTestId('wide-row-kit')).getByRole('button', { name: 'Kit' }));
    expect(screen.getByText('Click a name to see their days and change hours.')).toBeTruthy();
  });

  it('switches mode and period, but not past this month', () => {
    const props = renderWide();
    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(props.onMode).toHaveBeenCalledWith('week');
    expect(screen.getByRole('button', { name: 'Month' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('button', { name: 'Next month' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(props.onPeriod).toHaveBeenCalledWith(-1);
    fireEvent.click(screen.getByRole('button', { name: 'Print timesheets' }));
    expect(props.onPrint).toHaveBeenCalledWith(null);
  });

  it('says when there are no hours', () => {
    renderWide({ entries: [] });
    expect(screen.getByText('No hours this month.')).toBeTruthy();
    expect(screen.queryByTestId('wide-grid')).toBeNull();
    expect(screen.getByText('No changes this month.')).toBeTruthy();
  });
});
