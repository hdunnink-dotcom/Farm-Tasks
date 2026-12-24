import { useQuery } from '@tanstack/react-query';
import { getGetMapLayersQueryKey, getMapLayers, listPlaces, type FarmMapLayers } from '@workspace/api-client-react';

/** Last shapes the phone loaded, so the map still draws in a gully with no signal. */
export const MAP_STORE_KEY = 'farm-map-layers';

/** The shapes are for members only, so they go when someone signs out on this phone. */
export function forgetMapLayers(): void {
  try {
    localStorage.removeItem(MAP_STORE_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

function keptLayers(): FarmMapLayers | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(MAP_STORE_KEY) ?? 'null');
    return kept && typeof kept.layers === 'object' ? kept : undefined;
  } catch {
    return undefined;
  }
}

async function loadLayers(): Promise<FarmMapLayers> {
  const map = await getMapLayers();
  try {
    localStorage.setItem(MAP_STORE_KEY, JSON.stringify(map));
  } catch {
    // Storage full or blocked: the map still draws, it just is not kept.
  }
  return map;
}

export function useMapLayers() {
  return useQuery({
    queryKey: getGetMapLayersQueryKey(), queryFn: loadLayers, staleTime: 30 * 60_000, retry: 1,
    initialData: keptLayers, initialDataUpdatedAt: 0,
  });
}

/** The places with their shapes. Heavier than the list the pickers use, so only asked for a job with places. */
export function usePlaceShapes(enabled: boolean) {
  return useQuery({ queryKey: ['place-shapes'], queryFn: () => listPlaces({ shapes: 'true' }), enabled, staleTime: 30 * 60_000, retry: 1 });
}
