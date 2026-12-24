import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ listTickLists: vi.fn(), setTick: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ ...api, getListTickListsQueryKey: () => ['/api/lists'] }));

import { TickLists } from './tick-lists';

const LIST = { id: 'l1', name: 'Machines', every: 'week', memberIds: [], period: '2026-12-21', missed: ['Tyres'], lines: [
  { id: 'oil', text: 'Check the oil', tickedBy: null, tickedAt: null }, { id: 'water', text: 'Fill the water', tickedBy: 'Lou', tickedAt: '2026-12-21T22:00:00.000Z' },
] };
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TickLists scope="kit" myName="Kit" today="2026-12-24" /></QueryClientProvider>);
const text = () => screen.getByTestId('tick-list-l1').textContent;

describe('lists on Today', () => {
  beforeEach(() => { localStorage.clear(); vi.resetAllMocks(); api.listTickLists.mockResolvedValue({ lists: [LIST] }); });
  afterEach(cleanup);

  it('shows who did what, and ticks a line for the crew', async () => {
    api.setTick.mockResolvedValue(undefined);
    show();
    const box = await screen.findByLabelText('Check the oil');
    expect(text()).toContain('This week, 1 of 2 done');
    expect(text()).toContain('Lou, Tue');
    expect(text()).toContain('Left open last week: Tyres.');
    fireEvent.click(box);
    expect(text()).toContain('all done');
    await waitFor(() => expect(api.setTick).toHaveBeenCalledWith('l1', 'oil', expect.objectContaining({ period: '2026-12-21', done: true })));
  });

  it('keeps a tick, and the lists, without signal', async () => {
    show();
    api.setTick.mockRejectedValue(new TypeError('no signal'));
    fireEvent.click(await screen.findByLabelText('Check the oil'));
    await waitFor(() => expect(text()).toContain('waiting for signal'));
    cleanup();
    api.listTickLists.mockRejectedValue(new TypeError('no signal'));
    show();
    expect(text()).toContain('all done');
  });

  it('is not there without lists', async () => {
    api.listTickLists.mockResolvedValue({ lists: [] });
    show();
    await waitFor(() => expect(api.listTickLists).toHaveBeenCalled());
    expect(screen.queryByTestId('tick-lists')).toBeNull();
  });
});
