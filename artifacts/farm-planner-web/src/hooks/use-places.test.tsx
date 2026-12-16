import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACES_STORE_KEY, usePlaces } from './use-places';

const listPlaces = vi.hoisted(() => vi.fn());
vi.mock('@workspace/api-client-react', () => ({ listPlaces }));

const BLOCK = { id: 'p1', name: 'Test block', group: 'Orchards', subgroup: '', geometry: null, latitude: null, longitude: null, hidden: false, hiddenReason: '', source: 'manual', atlasRef: null };

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('usePlaces', () => {
  beforeEach(() => {
    localStorage.clear();
    listPlaces.mockReset();
  });

  it('keeps the list on the phone after it loads', async () => {
    listPlaces.mockResolvedValue([BLOCK]);
    const { result } = renderHook(() => usePlaces(true), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(JSON.parse(localStorage.getItem(PLACES_STORE_KEY) ?? '[]')).toEqual([BLOCK]);
  });

  it('shows the kept list when there is no signal', async () => {
    localStorage.setItem(PLACES_STORE_KEY, JSON.stringify([BLOCK]));
    listPlaces.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = renderHook(() => usePlaces(true), { wrapper });
    expect(result.current.data).toEqual([BLOCK]);
    await waitFor(() => expect(listPlaces).toHaveBeenCalled());
    expect(result.current.data).toEqual([BLOCK]);
  });
});
