import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { pinMyTask, setTaskDayOrder, unpinMyTask, type FarmTask, type TaskInput } from '@workspace/api-client-react';
import { sameDates, taskDays } from '@workspace/planner-rules';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { dayLabel } from '@/lib/plan-layout';
import { moveInput, movedDates } from '@/lib/plan-moves';

export const PINS_QUERY_KEY = ['task-pins'] as const;

/** The server's own words when it refuses, else a fallback. */
export function serverMessage(error: unknown, fallback: string): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  return typeof data?.error === 'string' && data.error ? data.error : fallback;
}

type SaveTask = (task: FarmTask | undefined, data: TaskInput) => Promise<FarmTask>;

/** Moves go through the offline queue; order and pins need a connection. */
export function usePlanActions({ saveTask, refresh, online, getTask }: {
  saveTask: SaveTask;
  refresh: () => unknown;
  online: boolean;
  /** The fieldbook's current copy, so Undo is based on what the server last sent. */
  getTask?: (id: string) => FarmTask | undefined;
}) {
  const queryClient = useQueryClient();

  const undoMove = useCallback(async (task: FarmTask, previousDates: string[]) => {
    try {
      await saveTask(task, moveInput(task, previousDates));
      toast({ title: 'Moved back.' });
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not move it back.'), variant: 'destructive' });
    }
  }, [saveTask]);

  /** True when the move was saved (locally at least). */
  const moveJob = useCallback(async (task: FarmTask, fromDate: string | null, toDate: string): Promise<boolean> => {
    const previous = taskDays(task);
    const next = movedDates(task, fromDate, toDate);
    if (sameDates(previous, next)) return false;
    try {
      const moved = await saveTask(task, moveInput(task, next));
      toast({
        title: `Moved to ${dayLabel(toDate)}.`,
        action: <ToastAction altText="Undo the move" onClick={() => void undoMove(getTask?.(moved.id) ?? moved, previous)}>Undo</ToastAction>,
      });
      return true;
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not move the job.'), variant: 'destructive' });
      return false;
    }
  }, [saveTask, undoMove, getTask]);

  const reorderDay = useCallback(async (date: string, taskIds: string[]) => {
    if (!online) {
      toast({ title: 'Reconnect to change the order.' });
      return;
    }
    try {
      await setTaskDayOrder({ date, taskIds });
      await refresh();
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not save the order.'), variant: 'destructive' });
    }
  }, [online, refresh]);

  const pin = useCallback(async (taskId: string) => {
    try {
      await pinMyTask({ taskId });
      await queryClient.invalidateQueries({ queryKey: PINS_QUERY_KEY });
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not pin the job.'), variant: 'destructive' });
    }
  }, [queryClient]);

  const unpin = useCallback(async () => {
    try {
      await unpinMyTask();
      await queryClient.invalidateQueries({ queryKey: PINS_QUERY_KEY });
    } catch (error) {
      toast({ title: serverMessage(error, 'Could not take the pin off.'), variant: 'destructive' });
    }
  }, [queryClient]);

  return { moveJob, undoMove, reorderDay, pin, unpin };
}
