import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@workspace/api-client-react', () => ({
  listTaskMoves: async () => ({ moves: [], unseenCount: 2 }),
  listPendingFarmTasks: async () => ({ tasks: [], pendingCount: 1 }),
  listSkippedFarmTasks: async () => ({ tasks: [], uncheckedCount: 3 }),
  listSprayRecords: async () => ({ records: [{ id: 'r1' }, { id: 'r2' }] }),
  listFieldNews: async () => ({ news: [{ id: 'm1' }] }),
  getListAssistantProposalsQueryKey: () => ['/api/assistant/proposals'],
  listAssistantProposals: async () => [{ id: 1, tasks: [{ status: 'pending' }, { status: 'pending' }, { status: 'approved' }] }],
  listStock: async () => ({ items: [], flags: [{ id: 'f1', status: 'needed' }, { id: 'f2', status: 'ordered' }] }),
}));

import { useNeedsYouCount } from './use-moves';
import { STOCK_QUERY_KEY } from './use-stock';

afterEach(cleanup);

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe('useNeedsYouCount', () => {
  it('adds up moves, news from the map, waiting jobs, skipped jobs, BioGro records to check, products to order and suggestions', async () => {
    const { result } = renderHook(() => useNeedsYouCount(true), { wrapper });
    await waitFor(() => expect(result.current).toBe(12));
  });

  it('counts only the suggestions for a manager who is not the farm manager', async () => {
    const { result } = renderHook(() => useNeedsYouCount(false, true), { wrapper });
    await waitFor(() => expect(result.current).toBe(2));
  });

  it('is nothing for crew, also when the stock list is already loaded for them', async () => {
    const client = new QueryClient();
    client.setQueryData(STOCK_QUERY_KEY, { items: [], flags: [{ id: 'f1', status: 'needed' }] });
    const { result } = renderHook(() => useNeedsYouCount(false, false), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    expect(result.current).toBe(0);
  });
});
