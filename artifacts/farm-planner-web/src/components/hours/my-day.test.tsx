import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FarmTask, HoursEntry } from '@workspace/api-client-react';
import { STANDARD_WORK_TYPES } from '@/hooks/use-work-types';
import { MyDay } from './my-day';

afterEach(cleanup);
const TODAY = '2026-12-15';
const entry = (extra: Partial<HoursEntry> = {}): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow rows', date: TODAY, hours: 4, note: '', savedOn: TODAY,
  changed: false, changedByName: '', category: 'Orchards', location: '', activity: '', ...extra,
});

function renderDay(extra: Partial<Parameters<typeof MyDay>[0]> = {}) {
  const props = {
    date: TODAY, today: TODAY, earliest: '2026-12-01', entries: [entry(), entry({ taskId: 'b', taskTitle: 'Water natives', hours: 2.5 })], jobs: [] as FarmTask[],
    submittedHours: null as number | null, workTypes: STANDARD_WORK_TYPES, onDate: vi.fn(), onEdit: vi.fn().mockResolvedValue({}),
    onAddJob: vi.fn().mockResolvedValue({}), onAddOther: vi.fn().mockResolvedValue({}), onSubmit: vi.fn().mockResolvedValue({}), ...extra,
  };
  render(<MyDay {...props} />);
  return props;
}

describe('MyDay', () => {
  it('shows the day with its total and submits it', async () => {
    const props = renderDay();
    expect(screen.getByTestId('my-day-total').textContent).toBe('Total6.5 h');
    fireEvent.click(screen.getByRole('button', { name: 'Submit my hours' }));
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledWith(6.5));
  });

  it('can say there was no work', async () => {
    const props = renderDay({ entries: [] });
    fireEvent.click(screen.getByRole('button', { name: "I didn't work this day" }));
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledWith(0));
  });

  it('shows a submitted day, and offers to submit again after a change', () => {
    renderDay({ submittedHours: 6.5 });
    expect(screen.getByRole('status').textContent).toBe('Submitted, 6.5 h.');
    expect(screen.queryByRole('button', { name: /^Submit/ })).toBeNull();
    cleanup();
    renderDay({ submittedHours: 4 });
    expect(screen.getByText('You submitted 4 h. Your hours have changed since.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit again' })).toBeTruthy();
  });

  it('shows why a day was not submitted', async () => {
    renderDay({ onSubmit: vi.fn().mockRejectedValue(new Error('Your hours for that day have changed.')) });
    fireEvent.click(screen.getByRole('button', { name: 'Submit my hours' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Your hours for that day have changed.'));
  });

  it('adds hours to a planned job without hours', async () => {
    const job = { id: 'c', task: 'Check traps' } as FarmTask;
    const props = renderDay({ jobs: [job] });
    fireEvent.click(screen.getByRole('button', { name: 'Add hours on Check traps' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Hours on Check traps'), { target: { value: '1.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add hours on Check traps' }));
    await waitFor(() => expect(props.onAddJob).toHaveBeenCalledWith(job, 1.25));
  });

  it('adds other hours on the day shown', async () => {
    const props = renderDay({ date: '2026-12-14' });
    fireEvent.click(screen.getByRole('button', { name: 'Add other hours' }));
    expect(screen.queryByLabelText('Day')).toBeNull();
    fireEvent.change(screen.getByLabelText('Main category'), { target: { value: 'Farm management' } });
    fireEvent.change(screen.getByLabelText('Type of work'), { target: { value: 'Meetings' } });
    fireEvent.change(screen.getByLabelText('Hours'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    await waitFor(() => expect(props.onAddOther).toHaveBeenCalledWith({ date: '2026-12-14', hours: 1, category: 'Farm management', activity: 'Meetings', note: '' }));
  });

  it('steps through days within the limits and waits for the hours to load', () => {
    const props = renderDay();
    expect((screen.getByRole('button', { name: 'Next day' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(props.onDate).toHaveBeenCalledWith('2026-12-14');
    cleanup();
    renderDay({ date: '2026-12-01', loading: true });
    expect((screen.getByRole('button', { name: 'Previous day' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Submit|work this day/ })).toBeNull();
  });
});
