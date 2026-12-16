import { useQuery } from '@tanstack/react-query';
import { listPlaces, type Place } from '@workspace/api-client-react';

/** Same key the generated client uses for GET /places. */
export const PLACES_QUERY_KEY = ['/api/places'] as const;
/** Last list the phone loaded, so the pickers still work with no signal. */
export const PLACES_STORE_KEY = 'farm-places';

function readKeptPlaces(): Place[] | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(PLACES_STORE_KEY) ?? 'null');
    return Array.isArray(kept) ? kept : undefined;
  } catch {
    return undefined;
  }
}

async function loadPlaces(): Promise<Place[]> {
  const places = await listPlaces();
  try {
    localStorage.setItem(PLACES_STORE_KEY, JSON.stringify(places));
  } catch {
    // Storage full or blocked: the list still shows, it just is not kept.
  }
  return places;
}

/** The farm's places list (hidden ones left out). Rarely changes, so kept for 10 minutes. */
export function usePlaces(enabled: boolean) {
  return useQuery({
    queryKey: PLACES_QUERY_KEY,
    queryFn: loadPlaces,
    enabled,
    staleTime: 10 * 60 * 1000,
    // The kept copy shows at once and counts as old, so a fresh list is still fetched.
    initialData: readKeptPlaces,
    initialDataUpdatedAt: 0,
  });
}
