import { useQuery } from '@tanstack/react-query';
import { listPendingFarmTasks, listSkippedFarmTasks, listTaskMoves } from '@workspace/api-client-react';

export const UNSEEN_MOVES_QUERY_KEY = ['task-moves', 'unseen'] as const;
export const WAITING_JOBS_QUERY_KEY = ['needs-you', 'waiting'] as const;
export const SKIPPED_JOBS_QUERY_KEY = ['needs-you', 'skipped'] as const;

/** Crew moves Harnold has not seen or undone yet. */
export function useUnseenMoves(enabled: boolean) {
  return useQuery({ queryKey: UNSEEN_MOVES_QUERY_KEY, queryFn: () => listTaskMoves({ unseen: true }), enabled, refetchInterval: 120_000 });
}

/** Jobs from the crew waiting for Harnold's check. */
export function useWaitingJobs(enabled: boolean) {
  return useQuery({ queryKey: WAITING_JOBS_QUERY_KEY, queryFn: () => listPendingFarmTasks(), enabled, refetchInterval: 120_000 });
}

/** Jobs the crew skipped that Harnold has not checked yet. */
export function useSkippedJobs(enabled: boolean) {
  return useQuery({ queryKey: SKIPPED_JOBS_QUERY_KEY, queryFn: () => listSkippedFarmTasks(), enabled, refetchInterval: 120_000 });
}

/** The number on the Needs you badge: unseen moves, waiting jobs and skipped jobs to check. */
export function useNeedsYouCount(enabled: boolean): number {
  const moves = useUnseenMoves(enabled);
  const waiting = useWaitingJobs(enabled);
  const skipped = useSkippedJobs(enabled);
  return (moves.data?.unseenCount ?? 0) + (waiting.data?.pendingCount ?? 0) + (skipped.data?.uncheckedCount ?? 0);
}
