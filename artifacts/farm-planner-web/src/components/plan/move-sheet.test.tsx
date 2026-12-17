import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FarmTask } from '@workspace/api-client-react';
import { MoveSheet } from './move-sheet';
import { testJob } from './plan-test-data';

const TODAY = '2026-12-16';
const openCard = vi.fn();

function renderSheet(task: FarmTask, extra: { isHarnold?: boolean; rainyDays?: string[]; tasks?: FarmTask[]; mode?: 'move' | 'copy'; workDaysById?: Record<string, number[]> } = {}) {
  const onPick = vi.fn();
  render(
    <MoveSheet task={task} fromDate="2026-12-17" tasks={extra.tasks ?? [task]} today={TODAY} rainyDays={extra.rainyDays ?? []}
      names={{ kit: 'Kit' }} isHarnold={extra.isHarnold ?? false} onPick={onPick} onClose={vi.fn()} onOpenCard={openCard} mode={extra.mode} workDaysById={extra.workDaysById} />,
  );
  return onPick;
}

const day = (date: string) => screen.getByTestId(`move-day-${date}`) as HTMLButtonElement;

describe('MoveSheet', () => {
  afterEach(cleanup);

  it('offers this week and next, with past days and the current day disabled', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'] }));
    expect(screen.getAllByTestId(/^move-day-/)).toHaveLength(14);
    expect(day('2026-12-15').disabled).toBe(true);
    expect(day('2026-12-15').textContent).toContain('Pick today or a later day.');
    expect(day('2026-12-17').disabled).toBe(true);
    expect(day('2026-12-17').textContent).toContain('Now');
    expect(day('2026-12-18').disabled).toBe(false);
  });

  it('disables days after the do-by for crew', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], doBy: '2026-12-18' }));
    expect(day('2026-12-22').disabled).toBe(true);
    expect(day('2026-12-22').textContent).toContain('This job must be done by 2026-12-18.');
  });

  it('shows soft warnings but still lets you pick', () => {
    const onPick = renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], weatherNeed: 'dry' }), { rainyDays: ['2026-12-21'] });
    expect(day('2026-12-21').textContent).toContain('Rain forecast');
    expect(day('2026-12-21').textContent).toContain('Extra day (Mon)');
    fireEvent.click(day('2026-12-21'));
    expect(onPick).toHaveBeenCalledWith('2026-12-21');
  });

  it('drops the Extra day warning on a day the person on the job works', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'] }), { workDaysById: { kit: [1, 2, 3] } });
    expect(day('2026-12-21').textContent).not.toContain('Extra day');
    expect(day('2026-12-24').textContent).toContain('Extra day (Thu)');
  });

  it('shows a full day', () => {
    const other = testJob('o', { scheduledDates: ['2026-12-22'], estimatedHours: 7 });
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], estimatedHours: 2 }), { tasks: [other] });
    expect(day('2026-12-22').textContent).toContain('Kit over 8 h (9 h)');
  });

  it('tells crew a fixed job cannot move', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], fixedDate: true }));
    expect(screen.getByRole('alert').textContent).toBe('This job has a fixed date. Ask Harnold to move it.');
    expect(day('2026-12-18').disabled).toBe(true);
  });

  it('lets crew move a job that came from the calendar', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], source: 'Google Calendar' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(day('2026-12-18').disabled).toBe(false);
  });

  it('lets Harnold move a fixed job and pick past the do-by', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'], fixedDate: true, doBy: '2026-12-18' }), { isHarnold: true });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(day('2026-12-22').disabled).toBe(false);
  });

  it('opens the full job card', () => {
    renderSheet(testJob('a', { scheduledDates: ['2026-12-17'] }));
    fireEvent.click(screen.getByRole('button', { name: 'Open job card' }));
    expect(openCard).toHaveBeenCalled();
  });
  it('copies a fixed job for crew, without the move lock', () => {
    const onPick = renderSheet(testJob('a', { fixedDate: true, scheduledDates: ['2026-12-17'] }), { mode: 'copy' });
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Copy Job a to another day');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(day('2026-12-18'));
    expect(onPick).toHaveBeenCalledWith('2026-12-18');
  });
});
