import { useQuery } from '@tanstack/react-query';
import { useStock } from './use-stock';
import { getListAssistantProposalsQueryKey, listAssistantProposals, listFieldNews, listNewCrewNotes, listPendingFarmTasks, listSkippedFarmTasks, listSprayRecords, listTaskMoves } from '@workspace/api-client-react';

export const UNSEEN_MOVES_QUERY_KEY = ['task-moves', 'unseen'] as const;
export const WAITING_JOBS_QUERY_KEY = ['needs-you', 'waiting'] as const;
export const SKIPPED_JOBS_QUERY_KEY = ['needs-you', 'skipped'] as const;
export const WAITING_RECORDS_QUERY_KEY = ['needs-you', 'spray-records'] as const;

export const NEW_NOTES_QUERY_KEY = ['needs-you', 'notes'] as const;

export const FIELD_NEWS_QUERY_KEY = ['needs-you', 'field-news'] as const;

/** Areas ticked off and traps set by others that Harnold has not seen yet. */
export function useFieldNews(enabled: boolean) {
  return useQuery({ queryKey: FIELD_NEWS_QUERY_KEY, queryFn: () => listFieldNews(), enabled, refetchInterval: 120_000 });
}

/** Crew notes Harnold has not seen yet. */
export function useNewCrewNotes(enabled: boolean) {
  return useQuery({ queryKey: NEW_NOTES_QUERY_KEY, queryFn: () => listNewCrewNotes(), enabled, refetchInterval: 120_000 });
}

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

/** BioGro records from spray jobs waiting for Harnold's check. */
export function useWaitingSprayRecords(enabled: boolean) {
  return useQuery({ queryKey: WAITING_RECORDS_QUERY_KEY, queryFn: () => listSprayRecords({ status: 'waiting' }), enabled, refetchInterval: 120_000 });
}

/** What the assistant suggested, for any manager. */
export function useSuggestions(enabled: boolean) {
  return useQuery({ queryKey: getListAssistantProposalsQueryKey(), queryFn: () => listAssistantProposals(), enabled, refetchInterval: 120_000 });
}

/** The number on the Needs you badge: unseen moves, news from the map, new crew notes, waiting jobs, skipped jobs, BioGro records to check, products to order and suggestions. */
export function useNeedsYouCount(enabled: boolean, isManager = enabled): number {
  const moves = useUnseenMoves(enabled);
  const waiting = useWaitingJobs(enabled);
  const skipped = useSkippedJobs(enabled);
  const records = useWaitingSprayRecords(enabled);
  const notes = useNewCrewNotes(enabled);
  const news = useFieldNews(enabled);
  const stock = useStock(enabled);
  const suggestions = useSuggestions(isManager);
  const suggested = suggestions.data?.flatMap((proposal) => proposal.tasks).filter((task) => task.status === 'pending').length ?? 0;
  // The stock list is also loaded for crew, so what is switched off must not count.
  const toOrder = enabled ? stock.data?.flags.filter((flag) => flag.status === 'needed').length ?? 0 : 0;
  return (moves.data?.unseenCount ?? 0) + (waiting.data?.pendingCount ?? 0) + (skipped.data?.uncheckedCount ?? 0) + (records.data?.records.length ?? 0) + (notes.data?.notes.length ?? 0) + (news.data?.news.length ?? 0) + toOrder + suggested;
}
