import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ hours: vi.fn(), note: vi.fn(), check: vi.fn(), clock: vi.fn() }));
vi.mock('@workspace/api-client-react', async (importOriginal) => ({ ...(await importOriginal<typeof import('@workspace/api-client-react')>()), setMyTaskHours: api.hours, addCrewNote: api.note, addTrapCheck: api.check, setMyClock: api.clock }));

import { flushHours, queueHours, refusedHours } from '@/lib/hours-outbox';
import { flushClock, queueClock } from '@/lib/clock-outbox';
import { flushNotes, queueNote, refusedNotes } from '@/lib/notes-outbox';
import { flushField, queueCheck, refusedField } from '@/lib/field-outbox';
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

it('shows a refused trap check and sends it again', async () => {
  const input = { trapId: 't1', day: '2026-12-29', caught: 'Rat', count: 1, newBait: false, note: '' };
  queueCheck('kit', 'c1', input, 'Trap 1');
  await flushField('kit', { mark: refuse, check: refuse, trap: refuse });
  render(<NotSaved scope="kit" />);
  expect(screen.getByTestId('not-saved').textContent).toContain('Check of Trap 1');
  api.check.mockResolvedValue(undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByTestId('not-saved')).toBeNull());
  expect(api.check).toHaveBeenCalledWith('c1', input);
  expect(refusedField('kit')).toEqual([]);
});

it('shows a refused day on the clock and sends it again', async () => {
  const input = { date: '2026-12-31', start: '08:00', finish: '16:30', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 8 }], submitHours: 8 };
  queueClock('kit', input);
  await flushClock('kit', refuse);
  render(<NotSaved scope="kit" />);
  expect(screen.getByTestId('not-saved').textContent).toContain('8:00 to 16:30, 30 min break, 8 h');
  api.clock.mockResolvedValue({ clock: [], submitted: true });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByTestId('not-saved')).toBeNull());
  expect(api.clock).toHaveBeenCalledWith(input);
});
