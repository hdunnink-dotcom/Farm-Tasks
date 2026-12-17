import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OtherHoursForm } from './other-hours-form';

afterEach(cleanup);

function renderForm(extra: Partial<Parameters<typeof OtherHoursForm>[0]> = {}) {
  const props = {
    today: '2026-12-17', earliest: '2026-12-03', workTypes: ['Admin', 'Orchard'],
    onSave: vi.fn().mockResolvedValue(undefined), ...extra,
  };
  render(<OtherHoursForm {...props} />);
  return props;
}

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('OtherHoursForm', () => {
  it('saves other hours with work type, activity and note', async () => {
    const props = renderForm();
    fill('Work type', 'Admin');
    fill('Activity', 'General admin');
    fill('Hours', '1.5');
    fill('Note', 'Reply emails');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(props.onSave).toHaveBeenCalledWith({ date: '2026-12-17', hours: 1.5, category: 'Admin', activity: 'General admin', note: 'Reply emails' });
    await waitFor(() => expect((screen.getByLabelText('Hours') as HTMLInputElement).value).toBe(''));
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('');
    expect((screen.getByLabelText('Work type') as HTMLSelectElement).value).toBe('Admin');
  });

  it('asks for a work type and quarter hours', () => {
    const props = renderForm();
    fill('Hours', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick a work type.');
    fill('Work type', 'Orchard');
    fill('Hours', '1.3');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Hours must be 0.25 to 16 in quarter hours.');
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('refuses a day before the earliest', () => {
    const props = renderForm();
    fill('Day', '2026-12-01');
    fill('Work type', 'Orchard');
    fill('Hours', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick today or a day in the last 14 days.');
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('shows a save problem from the server', async () => {
    renderForm({ onSave: vi.fn().mockRejectedValue(new Error('Could not save the hours.')) });
    fill('Work type', 'Orchard');
    fill('Hours', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Could not save the hours.'));
  });
});
