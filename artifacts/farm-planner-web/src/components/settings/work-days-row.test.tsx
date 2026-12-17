import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkDaysRow } from './work-days-row';

afterEach(cleanup);

describe('WorkDaysRow', () => {
  it('sends the new days, sorted, when a day is ticked', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<WorkDaysRow name="Kit" workDays={[2, 3, 4]} oddJobs={false} onChange={onChange} />);
    expect((screen.getByLabelText('Kit Tue') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Kit Mon') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText('Kit Mon'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ workDays: [1, 2, 3, 4], oddJobs: false }));
  });

  it('refuses to untick the last work day', () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<WorkDaysRow name="Lou" workDays={[3]} oddJobs={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Lou Wed'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Pick at least one work day.');
    expect((screen.getByLabelText('Lou Wed') as HTMLInputElement).checked).toBe(true);
  });

  it('sends odd jobs only when ticked', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<WorkDaysRow name="Sam" workDays={[2, 3, 4]} oddJobs={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Sam odd jobs only'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ workDays: [2, 3, 4], oddJobs: true }));
  });

  it('shows a server error in the same alert', async () => {
    const onChange = vi.fn().mockRejectedValue(new Error('Team member not found.'));
    render(<WorkDaysRow name="Kit" workDays={[2, 3, 4]} oddJobs={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Kit Fri'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Team member not found.'));
  });

  it("can leave out odd jobs only, for Harnold's own days", () => {
    render(<WorkDaysRow name="Kit" workDays={[2]} oddJobs={false} showOddJobs={false} onChange={vi.fn()} />);
    expect(screen.queryByLabelText('Kit odd jobs only')).toBeNull();
  });
});
