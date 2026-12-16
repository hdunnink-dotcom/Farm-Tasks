import { useQuery } from '@tanstack/react-query';
import { listTaskPins } from '@workspace/api-client-react';
import { PINS_QUERY_KEY } from '@/hooks/use-plan-actions';

/** Who is on which job. Refreshed every minute so Harnold sees steps tick over. */
export function usePins(enabled: boolean) {
  return useQuery({ queryKey: PINS_QUERY_KEY, queryFn: () => listTaskPins(), enabled, refetchInterval: 60_000 });
}
