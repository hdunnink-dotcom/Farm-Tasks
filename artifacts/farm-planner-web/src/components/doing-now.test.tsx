import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DoingNow } from './doing-now';
import { TEST_PLACES as places } from './place-test-data';

afterEach(() => { cleanup(); localStorage.clear(); });


describe('DoingNow', () => {
  it('opens a sheet from the big button and starts the job with what I typed', async () => {
    const onStart = vi.fn().mockResolvedValue(undefined);
    render(<DoingNow places={places} onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: 'Doing it now' }));
    fireEvent.change(screen.getByLabelText('What are you doing?'), { target: { value: 'Fix the trough leak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith('Fix the trough leak', expect.objectContaining({ placeIds: [] }));
  });

  it('needs to know what the job is', () => {
    const onStart = vi.fn();
    render(<DoingNow places={places} onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: 'Doing it now' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('alert').textContent).toBe('Say what you are doing.');
    expect(onStart).not.toHaveBeenCalled();
  });

  it('lets me pick a place', () => {
    const onStart = vi.fn().mockResolvedValue(undefined);
    render(<DoingNow places={places} onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: 'Doing it now' }));
    fireEvent.change(screen.getByLabelText('What are you doing?'), { target: { value: 'Prop up a branch' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick from a list' }));
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith('Prop up a branch', expect.objectContaining({ placeIds: ['g1'], location: 'Fern gully' }));
  });
});
