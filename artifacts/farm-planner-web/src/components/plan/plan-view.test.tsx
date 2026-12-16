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
