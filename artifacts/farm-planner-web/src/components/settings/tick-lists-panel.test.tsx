import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ listTickLists: vi.fn(), saveTickList: vi.fn(), deleteTickList: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ ...api, getListTickListsQueryKey: () => ['/api/lists'] }));

import { TickListsPanel } from './tick-lists-panel';

const LIST = { id: 'l1', name: 'Machines', every: 'month', memberIds: ['kit'], period: '2026-12', missed: [], lines: [{ id: 'a', text: 'Oil', tickedBy: null, tickedAt: null }] };
beforeEach(() => {
  vi.resetAllMocks();
  api.listTickLists.mockResolvedValue({ lists: [LIST] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TickListsPanel people={[{ clerkId: 'kit', displayName: 'Kit' }, { clerkId: 'lou', displayName: 'Lou' }]} /></QueryClientProvider>);
});
afterEach(cleanup);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('adds a list with one thing on each line', async () => {
  click('Add a list');
  expect((screen.getByRole('button', { name: 'Save list' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Orchard walk' } });
  fireEvent.change(screen.getByLabelText(/What to check/), { target: { value: 'Traps\n\n Irrigation ' } });
  fireEvent.click(screen.getByLabelText('Lou'));
  click('Save list');
  await screen.findByText('Orchard walk is saved.');
  expect(api.saveTickList).toHaveBeenCalledWith(expect.any(String), { name: 'Orchard walk', every: 'week', lines: ['Traps', 'Irrigation'], memberIds: ['lou'] });
});

it('changes a list, and asks before removing one', async () => {
  await screen.findByText('Monthly, 1 line, Kit');
  click('Change Machines');
  expect((screen.getByLabelText(/What to check/) as HTMLTextAreaElement).value).toBe('Oil');
  click('Cancel');
  click('Remove Machines');
  expect(api.deleteTickList).not.toHaveBeenCalled();
  click('Yes, remove');
  await waitFor(() => expect(api.deleteTickList).toHaveBeenCalledWith('l1'));
});
