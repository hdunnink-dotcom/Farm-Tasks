import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ prepareFarmEvent: state.prepare }));

import { EventPrepForm } from './event-prep-form';

const fill = () => {
  fireEvent.change(screen.getByLabelText('What is on?'), { target: { value: ' Owner arrives ' } });
  fireEvent.change(screen.getByLabelText('First day'), { target: { value: '2027-01-20' } });
};
const go = () => fireEvent.click(screen.getByRole('button', { name: 'Suggest the jobs' }));

beforeEach(() => { state.prepare.mockReset(); });
afterEach(cleanup);

it('asks for the jobs, says how many there are and starts again', async () => {
  state.prepare.mockResolvedValue({ jobs: 4 });
  const onReady = vi.fn();
  render(<EventPrepForm onReady={onReady} />);
  go();
  expect(screen.getByRole('alert').textContent).toContain('name and a day');
  fill();
  go();
  await waitFor(() => expect(onReady).toHaveBeenCalledWith('4 jobs to check for Owner arrives.'));
  expect(state.prepare).toHaveBeenCalledWith({ title: 'Owner arrives', date: '2027-01-20', notes: '' });
  expect((screen.getByLabelText('What is on?') as HTMLInputElement).value).toBe('');
});

it('keeps what was typed when it fails', async () => {
  state.prepare.mockRejectedValue(new Error('x'));
  render(<EventPrepForm onReady={vi.fn()} />);
  fill();
  go();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Try again'));
  expect((screen.getByLabelText('First day') as HTMLInputElement).value).toBe('2027-01-20');
});
