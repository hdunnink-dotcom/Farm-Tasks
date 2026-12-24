import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ hours: vi.fn(), note: vi.fn() }));
vi.mock('@workspace/api-client-react', async (importOriginal) => ({ ...(await importOriginal<typeof import('@workspace/api-client-react')>()), setMyTaskHours: api.hours, addCrewNote: api.note }));

import { flushHours, queueHours, refusedHours } from '@/lib/hours-outbox';
import { flushNotes, queueNote, refusedNotes } from '@/lib/notes-outbox';
import { NotSaved } from './not-saved';

const refuse = () => Promise.reject(Object.assign(new Error('December 2026 is approved.'), { status: 409 }));
beforeEach(() => { localStorage.clear(); api.hours.mockReset(); api.note.mockReset(); });
afterEach(cleanup);

it('shows refused hours with the job, day and reason, and sends them again', async () => {
  render(<NotSaved scope="kit" />);
  expect(screen.queryByTestId('not-saved')).toBeNull();
  queueHours('kit', { taskId: 'a', title: 'Release gully 1', date: '2026-12-31', hours: 6 });
  await act(async () => { await flushHours('kit', refuse); });
  const box = screen.getByTestId('not-saved');
  for (const words of ['Release gully 1', '31 Dec', '6 h', 'December 2026 is approved.']) expect(box.textContent).toContain(words);
  api.hours.mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByTestId('not-saved')).toBeNull());
  expect(api.hours).toHaveBeenCalledWith('a', { date: '2026-12-31', hours: 6 });
  expect(refusedHours('kit')).toEqual([]);
});

it('keeps the words of a refused note until they are removed', async () => {
  queueNote('kit', { id: 'n1', taskId: 'a', title: 'Mow', text: 'Gate is broken' });
  await flushNotes('kit', refuse);
  render(<NotSaved scope="kit" />);
  expect(screen.getByTestId('not-saved').textContent).toContain('Gate is broken');
  api.note.mockRejectedValue(Object.assign(new Error('x'), { status: 404, data: { error: 'Job not found.' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByTestId('not-saved').textContent).toContain('Job not found.'));
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  expect(screen.queryByTestId('not-saved')).toBeNull();
  expect(refusedNotes('kit')).toEqual([]);
});
