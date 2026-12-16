import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToPlanList } from './to-plan-list';
import { testJob } from './plan-test-data';

describe('ToPlanList', () => {
  afterEach(cleanup);

  it('lists unplanned jobs, soonest do-by first', () => {
    render(<ToPlanList tasks={[
      testJob('none'),
      testJob('late', { doBy: '2027-01-20' }),
      testJob('soon', { doBy: '2026-12-22', estimatedHours: 2 }),
      testJob('planned', { doBy: '2026-12-20', scheduledDates: ['2026-12-18'] }),
    ]} onOpen={vi.fn()} />);
    expect(screen.getAllByTestId(/^to-plan-/).map((row) => row.getAttribute('data-testid'))).toEqual(['to-plan-soon', 'to-plan-late', 'to-plan-none']);
    expect(screen.getByTestId('to-plan-soon').textContent).toContain('Do by Tue 22');
    expect(screen.getByTestId('to-plan-soon').textContent).toContain('2 h');
  });

  it('says so when everything is planned', () => {
    render(<ToPlanList tasks={[]} onOpen={vi.fn()} />);
    expect(screen.getByText('Everything is on a day.')).toBeTruthy();
  });

  it('opens a job', () => {
    const onOpen = vi.fn();
    render(<ToPlanList tasks={[testJob('soon')]} onOpen={onOpen} />);
    fireEvent.click(screen.getByTestId('to-plan-soon'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'soon' }));
  });
});
