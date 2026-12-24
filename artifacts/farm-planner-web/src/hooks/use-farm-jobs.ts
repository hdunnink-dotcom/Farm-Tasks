import { useQuery } from '@tanstack/react-query';
import { listFarmJobs } from '@workspace/api-client-react';

/** The whole farm's jobs for crew to search through. Not kept on the phone: only your own jobs are. */
export function useFarmJobs(enabled: boolean) {
  return useQuery({
    queryKey: ['/api/farm-jobs'],
    queryFn: async () => (await listFarmJobs()).tasks,
    enabled,
    staleTime: 60 * 1000,
  });
}
