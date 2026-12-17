import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { HoursEntry } from '@workspace/api-client-react';
import { TimesheetPrint } from './timesheet-print';

afterEach(cleanup);

const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow rows', date: '2026-09-02', hours: 2,
  note: '', savedOn: '2026-09-02', changed: false, changedByName: '', category: 'Orchard', location: '', activity: 'Mowing', ...extra,
});
const entries = [
  entry({}),
  entry({ date: '2026-09-01', taskId: 'other-admin-general-admin', taskTitle: 'Admin: General admin', category: 'Admin', activity: 'General admin', hours: 5.5, note: 'Reply emails and check the BioGro list' }),
  entry({ date: '2026-09-03', taskId: 'gone', taskTitle: 'Old job', category: '', activity: '', hours: 0.5 }),
  entry({ memberId: 'lou', memberName: 'Lou', date: '2026-09-02', hours: 3 }),
  entry({ memberId: 'sam', memberName: 'Sam', date: '2026-10-01', hours: 4 }),
];

const props = { monthStart: '2026-09-01', entries, preparedOn: '2026-10-02' };

describe('TimesheetPrint', () => {
  it('prints one person\'s timesheet like the payroll PDF', () => {
    render(<TimesheetPrint {...props} memberId="kit" />);
    const page = screen.getByTestId('timesheet-page-kit');
    expect(screen.queryByTestId('timesheet-summary')).toBeNull();
    expect(screen.queryByTestId('timesheet-page-lou')).toBeNull();
    expect(page.textContent).toContain('Timesheet - Kit - September 2026');
    expect(page.textContent).toContain('Ref: PAY-SEP-2026');
    expect(page.textContent).toContain('8.00 hrs');
    const rows = within(page).getAllByTestId('timesheet-row').map((row) => row.textContent);
    expect(rows[0]).toContain('01 Sep');
    expect(rows[0]).toContain('Reply emails and check the BioGro list');
    expect(rows[1]).toContain('02 Sep');
    expect(rows[1]).toContain('Mow rows');
    expect(rows[2]).toContain('Unallocated');
    expect(within(page).getByTestId('timesheet-total').textContent).toContain('8.00');
    const totals = within(page).getAllByTestId('category-total').map((row) => row.textContent);
    expect(totals).toEqual(['Admin5.50', 'Orchard2.00', 'Unallocated0.50']);
  });

  it('prints a summary then a page per person', () => {
    render(<TimesheetPrint {...props} memberId={null} />);
    const summary = screen.getByTestId('timesheet-summary');
    expect(summary.textContent).toContain('Hours Summary - September 2026');
    expect(summary.textContent).toContain('Prepared: 2 October 2026');
    const people = within(summary).getAllByTestId('summary-person').map((row) => row.textContent);
    expect(people).toEqual(['Kit38.00', 'Lou13.00']);
    const pages = screen.getAllByTestId(/^timesheet-page-/).map((page) => page.dataset.testid);
    expect(pages).toEqual(['timesheet-page-kit', 'timesheet-page-lou']);
  });

  it('leaves out people with no hours that month', () => {
    render(<TimesheetPrint {...props} memberId={null} />);
    expect(screen.queryByTestId('timesheet-page-sam')).toBeNull();
  });
});
