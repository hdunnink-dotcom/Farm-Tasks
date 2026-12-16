import { useQuery } from '@tanstack/react-query';
import { listPlaces } from '@workspace/api-client-react';

/** Same key the generated client uses for GET /places. */
export const PLACES_QUERY_KEY = ['/api/places'] as const;

/** The farm's places list (hidden ones left out). Rarely changes, so kept for 10 minutes. */
export function usePlaces(enabled: boolean) {
  return useQuery({ queryKey: PLACES_QUERY_KEY, queryFn: () => listPlaces(), enabled, staleTime: 10 * 60 * 1000 });
}
