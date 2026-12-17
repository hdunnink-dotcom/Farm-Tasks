import { useQuery } from '@tanstack/react-query';
import { listSprayPlan } from '@workspace/api-client-react';

/** Same key the generated client uses for GET /spray-plan. */
export const SPRAY_PLAN_QUERY_KEY = ['/api/spray-plan'] as const;

/** Every approved spray job for the crew, for the spray list and the skip overview. */
export function useSprayPlan(enabled: boolean) {
  return useQuery({
    queryKey: SPRAY_PLAN_QUERY_KEY,
    queryFn: async () => (await listSprayPlan()).tasks,
    enabled,
    staleTime: 60 * 1000,
  });
}
