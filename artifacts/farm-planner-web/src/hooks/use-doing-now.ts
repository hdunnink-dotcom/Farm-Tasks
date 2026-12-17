import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { pinMyTask, type FarmTask, type TaskInput } from '@workspace/api-client-react';
import type { WhereValue } from '@/components/where-section';
import { PINS_QUERY_KEY, serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { doingNowInput, startDoingNow } from '@/lib/doing-now';

/** Starts a job found on the spot from Home or Plan. Throws, after a notice, when it could not be saved. */
export function useDoingNow(
  offline: { saveTask: (task: undefined, input: TaskInput) => Promise<FarmTask>; syncNow: () => Promise<unknown>; online: boolean },
  member: { clerkId: string; displayName?: string } | null | undefined,
  today: string,
) {
  const queryClient = useQueryClient();
  return useCallback(async (what: string, where: WhereValue): Promise<FarmTask> => {
    if (!member) throw new Error('Not signed in.');
    try {
      const task = await startDoingNow({
        saveTask: offline.saveTask,
        syncNow: offline.syncNow,
        pin: async (taskId) => { await pinMyTask({ taskId }); await queryClient.invalidateQueries({ queryKey: PINS_QUERY_KEY }); },
      }, doingNowInput(what, where, today, { clerkId: member.clerkId, displayName: member.displayName ?? '' }), offline.online);
      toast({ title: 'Started. Tap Done on the job when you finish.' });
      return task;
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not start the job.'), variant: 'destructive' });
      throw error;
    }
  }, [member, offline.online, offline.saveTask, offline.syncNow, queryClient, today]);
}
