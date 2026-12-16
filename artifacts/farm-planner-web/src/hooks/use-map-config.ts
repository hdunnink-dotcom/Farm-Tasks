import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';

export type MapConfig = { linzApiKey: string | null };

export function useMapConfig() {
  return useQuery({
    queryKey: ['map-config'],
    queryFn: () => customFetch<MapConfig>('/api/map/config'),
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
