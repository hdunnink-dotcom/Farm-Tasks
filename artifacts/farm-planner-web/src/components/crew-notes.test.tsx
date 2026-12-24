import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';

const api = vi.hoisted(() => ({ addCrewNote: vi.fn() }));
vi.mock('@workspace/api-client-react', () => api);

import { JobCrewNotes } from './crew-notes';
import { pendingNotes } from '@/lib/notes-outbox';

const task = (id: string, extra = {}) => ({ id, task: 'Mow', ...extra }) as FarmTask;
const write = (text: string) => {
  fireEvent.change(screen.getByLabelText('Add a note'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
};

beforeEach(() => { localStorage.clear(); api.addCrewNote.mockReset(); });
afterEach(cleanup);

it('shows who wrote what, and sends a new note once', async () => {
  api.addCrewNote.mockResolvedValue({});
  render(<JobCrewNotes scope="kit" task={task('a', { crewNotes: [{ id: 'n1', memberName: 'Lou', text: 'Gate is broken', createdAt: '2026-12-24T01:00:00Z' }] })} />);
  expect(screen.getByTestId('crew-notes').textContent).toMatch(/Lou, Thu,? 24 Dec.*2:00.*Gate is broken/);
  write(' Fixed it ');
  await waitFor(() => expect(screen.getByTestId('crew-notes').textContent).toContain('You, just now'));
  expect(api.addCrewNote.mock.calls).toEqual([['a', { id: expect.any(String), text: 'Fixed it', writtenAt: expect.any(String) }]]);
  expect(pendingNotes('kit')).toEqual([]);
});

it('keeps notes on the phone without signal, and sends them all when it is back', async () => {
  api.addCrewNote.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<JobCrewNotes scope="kit" task={task('b')} />);
  write('One');
  write('Two');
  await waitFor(() => expect(screen.getAllByText(/waiting to send/)).toHaveLength(2));
  expect(pendingNotes('kit').map((note) => note.text)).toEqual(['One', 'Two']);
  api.addCrewNote.mockReset().mockResolvedValue({});
  window.dispatchEvent(new Event('online'));
  await waitFor(() => expect(pendingNotes('kit')).toEqual([]));
  expect(api.addCrewNote.mock.calls.map(([, note]) => note.text)).toEqual(['One', 'Two']);
});

it('is only for reading without an account, and gone when empty', () => {
  const { container } = render(<JobCrewNotes scope={null} task={task('c')} />);
  expect(container.innerHTML).toBe('');
});
