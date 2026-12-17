import { useQuery } from '@tanstack/react-query';
import { getSpraySetup, listSavedMixes, type SpraySetup } from '@workspace/api-client-react';

/** Same key the generated client uses for GET /spray/setup. */
export const SPRAY_SETUP_QUERY_KEY = ['/api/spray/setup'] as const;
/** Last setup the phone loaded, so the mix and its warnings work with no signal. */
export const SPRAY_SETUP_STORE_KEY = 'farm-spray-setup';

function readKeptSetup(): SpraySetup | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(SPRAY_SETUP_STORE_KEY) ?? 'null');
    return kept && Array.isArray(kept.products) && Array.isArray(kept.rules) ? kept : undefined;
  } catch {
    return undefined;
  }
}

async function loadSetup(): Promise<SpraySetup> {
  const setup = await getSpraySetup();
  try {
    localStorage.setItem(SPRAY_SETUP_STORE_KEY, JSON.stringify(setup));
  } catch {
    // Storage full or blocked: the setup still shows, it just is not kept.
  }
  return setup;
}

/** Stock list, rules, recent sprays and block details for spray jobs. */
export function useSpraySetup(enabled: boolean) {
  return useQuery({
    queryKey: SPRAY_SETUP_QUERY_KEY,
    queryFn: loadSetup,
    enabled,
    staleTime: 5 * 60 * 1000,
    initialData: readKeptSetup,
    initialDataUpdatedAt: 0,
  });
}

/** Same key the generated client uses for GET /spray/mixes. */
export const SAVED_MIXES_QUERY_KEY = ['/api/spray/mixes'] as const;

/** Harnold's saved mixes, to start a job's mix from. */
export function useSavedMixes(enabled: boolean) {
  return useQuery({ queryKey: SAVED_MIXES_QUERY_KEY, queryFn: async () => (await listSavedMixes()).mixes, enabled, staleTime: 60 * 1000 });
}
