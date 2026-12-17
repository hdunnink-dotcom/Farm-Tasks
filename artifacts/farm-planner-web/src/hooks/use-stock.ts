import { useQuery } from '@tanstack/react-query';
import { listStock } from '@workspace/api-client-react';

/** Same key the generated client uses for GET /stock. */
export const STOCK_QUERY_KEY = ['/api/stock'] as const;

/** On hand for every input and the open To order list. */
export function useStock(enabled: boolean) {
  return useQuery({ queryKey: STOCK_QUERY_KEY, queryFn: () => listStock(), enabled, staleTime: 60 * 1000, refetchInterval: 120_000 });
}
