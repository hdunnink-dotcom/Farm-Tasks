import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@workspace/api-client-react', () => ({
  listTaskMoves: async () => ({ moves: [], unseenCount: 2 }),
  listPendingFarmTasks: async () => ({ tasks: [], pendingCount: 1 }),
  listSkippedFarmTasks: async () => ({ tasks: [], uncheckedCount: 3 }),
  listSprayRecords: async () => ({ records: [{ id: 'r1' }, { id: 'r2' }] }),
  listStock: async () => ({ items: [], flags: [{ id: 'f1', status: 'needed' }, { id: 'f2', status: 'ordered' }] }),
}));

import { useNeedsYouCount } from './use-moves';

afterEach(cleanup);

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe('useNeedsYouCount', () => {
  it('adds up moves, waiting jobs, skipped jobs, BioGro records to check and products to order', async () => {
    const { result } = renderHook(() => useNeedsYouCount(true), { wrapper });
    await waitFor(() => expect(result.current).toBe(9));
  });
});
