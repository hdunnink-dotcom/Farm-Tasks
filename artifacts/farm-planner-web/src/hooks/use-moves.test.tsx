import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@workspace/api-client-react', () => ({
  listTaskMoves: async () => ({ moves: [], unseenCount: 2 }),
  listPendingFarmTasks: async () => ({ tasks: [], pendingCount: 1 }),
  listSkippedFarmTasks: async () => ({ tasks: [], uncheckedCount: 3 }),
}));

import { useNeedsYouCount } from './use-moves';

afterEach(cleanup);

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe('useNeedsYouCount', () => {
  it('adds up moves, waiting jobs and skipped jobs to check', async () => {
    const { result } = renderHook(() => useNeedsYouCount(true), { wrapper });
    await waitFor(() => expect(result.current).toBe(6));
  });
});
