import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PlanView } from './plan-view';
import { testJob } from './plan-test-data';

const THU = '2026-12-17';
const tasks = [
  testJob('kit-job', { scheduledDates: [THU] }),
  testJob('lou-job', { scheduledDates: [THU], assigneeId: 'lou', assigneeIds: ['lou'], assigneeNames: ['Lou'] }),
  testJob('next-week', { scheduledDates: ['2026-12-22'] }),
];

function renderView(isHarnold = true) {
  render(<PlanView tasks={tasks} isHarnold={isHarnold} myId={isHarnold ? 'harnold' : 'kit'} today="2026-12-16" width={1400} onOpen={vi.fn()} />);
}

describe('PlanView', () => {
  afterEach(cleanup);

  it('starts on this week and shows everyone for Harnold', () => {
    renderView();
    expect(screen.getByTestId('plan-job-kit-job')).toBeTruthy();
    expect(screen.getByTestId('plan-job-lou-job')).toBeTruthy();
    expect(screen.queryByTestId('plan-job-next-week')).toBeNull();
  });

  it('filters to one person', () => {
    renderView();
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'lou' } });
    expect(screen.queryByTestId('plan-job-kit-job')).toBeNull();
    expect(screen.getByTestId('plan-job-lou-job')).toBeTruthy();
  });

  it('goes to next week and back', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByTestId('plan-job-next-week')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'This week' }));
    expect(screen.getByTestId('plan-job-kit-job')).toBeTruthy();
  });

  it('shows the weekend behind a toggle', () => {
    renderView();
    expect(screen.queryByTestId('plan-day-2026-12-19')).toBeNull();
    fireEvent.click(screen.getByLabelText('Show weekend'));
    expect(screen.getByTestId('plan-day-2026-12-19')).toBeTruthy();
  });

  it('starts a worker on their own week, with no person picker', () => {
    renderView(false);
    expect(screen.queryByLabelText('Person')).toBeNull();
    expect(screen.getByTestId('plan-job-kit-job')).toBeTruthy();
    expect(screen.queryByTestId('plan-job-lou-job')).toBeNull();
  });
});

describe('PlanView views', () => {
  afterEach(cleanup);

  it('goes from Month to the Day that was tapped', () => {
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    fireEvent.click(screen.getByTestId('month-day-2026-12-17'));
    expect(screen.getByRole('tab', { name: 'Day' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('day-view').textContent).toContain('Thu 17 Dec');
    expect(within(screen.getByTestId('day-view')).getByTestId('plan-job-kit-job')).toBeTruthy();
  });

  it('opens Day on today', () => {
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: 'Day' }));
    expect(screen.getByTestId('day-view').textContent).toContain('Wed 16 Dec');
  });
});

describe('PlanView print and weather', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('prints the open work of the week on screen for the person picked', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<PlanView tasks={[...tasks, testJob('kit-done', { scheduledDates: [THU], done: true }), testJob('kit-late', { scheduledDates: ['2026-12-10'] })]} isHarnold myId="harnold" today="2026-12-16" width={1400} onOpen={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'kit' } });
    expect(screen.queryByTestId('route-print-sheet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Print week' }));
    expect(print).toHaveBeenCalledOnce();
    const sheet = screen.getByTestId('route-print-sheet');
    expect(sheet.textContent).toContain('Kit');
    expect(within(sheet).getByTestId('route-print-row-kit-job')).toBeTruthy();
    expect(within(sheet).getByTestId('route-print-row-kit-late')).toBeTruthy();
    expect(within(sheet).queryByTestId('route-print-row-lou-job')).toBeNull();
    expect(within(sheet).queryByTestId('route-print-row-kit-done')).toBeNull();
    fireEvent(window, new Event('afterprint'));
    expect(screen.queryByTestId('route-print-sheet')).toBeNull();
  });

  it('leaves late work off the print of another week', () => {
    vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<PlanView tasks={[...tasks, testJob('kit-late', { scheduledDates: ['2026-12-10'] })]} isHarnold myId="harnold" today="2026-12-16" width={1400} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Print week' }));
    expect(screen.getByTestId('route-print-row-next-week')).toBeTruthy();
    expect(screen.queryByTestId('route-print-row-kit-late')).toBeNull();
  });

  it('shows the weather above the week and the day, not the month', () => {
    render(<PlanView tasks={tasks} isHarnold myId="harnold" today="2026-12-16" width={1400} onOpen={vi.fn()} aboveGrid={<p>Rain by hour</p>} />);
    expect(screen.getByText('Rain by hour')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    expect(screen.queryByText('Rain by hour')).toBeNull();
  });
});
