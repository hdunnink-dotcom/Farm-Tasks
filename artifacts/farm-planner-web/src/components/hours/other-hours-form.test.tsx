import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { STANDARD_WORK_TYPES } from '@/hooks/use-work-types';
import { OtherHoursForm } from './other-hours-form';

afterEach(cleanup);

function renderForm(extra: Partial<Parameters<typeof OtherHoursForm>[0]> = {}) {
  const props = {
    today: '2026-12-17', earliest: '2026-12-03', workTypes: STANDARD_WORK_TYPES,
    onSave: vi.fn().mockResolvedValue(undefined), ...extra,
  };
  render(<OtherHoursForm {...props} />);
  return props;
}

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('OtherHoursForm', () => {
  it('saves other hours with category, type of work and note', async () => {
    const props = renderForm();
    fill('Main category', 'Farm management');
    fill('Type of work', 'General admin');
    fill('Hours', '1.5');
    fill('Note', 'Reply emails');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(props.onSave).toHaveBeenCalledWith({ date: '2026-12-17', hours: 1.5, category: 'Farm management', activity: 'General admin', note: 'Reply emails' });
    await waitFor(() => expect((screen.getByLabelText('Hours') as HTMLInputElement).value).toBe(''));
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('');
    expect((screen.getByLabelText('Main category') as HTMLSelectElement).value).toBe('Farm management');
  });

  it('asks for a work type and quarter hours', () => {
    const props = renderForm();
    fill('Hours', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick a main category.');
    fill('Main category', 'Orchards');
    fill('Type of work', 'Pruning');
    fill('Hours', '1.3');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Hours must be 0.25 to 16 in quarter hours.');
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('asks for the type of work when the category has some', () => {
    const props = renderForm();
    fill('Main category', 'Firewood');
    fill('Hours', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick the type of work.');
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('refuses a day before the earliest', () => {
    const props = renderForm();
    fill('Day', '2026-12-01');
    fill('Main category', 'Orchards');
    fill('Type of work', 'Pruning');
    fill('Hours', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick today or a day in the last 14 days.');
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('shows a save problem from the server', async () => {
    renderForm({ onSave: vi.fn().mockRejectedValue(new Error('Could not save the hours.')) });
    fill('Main category', 'Orchards');
    fill('Type of work', 'Pruning');
    fill('Hours', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Could not save the hours.'));
  });
});
