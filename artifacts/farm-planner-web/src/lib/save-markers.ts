import type { FarmTask, TaskInput } from '@workspace/api-client-react';
import { toast } from '@/hooks/use-toast';
import type { withMarkers } from '@/lib/job-markers';

/** Saves the markers changed on a job card's map, on every page that shows the card. */
export function saveMarkers(saveTask: (task: FarmTask, input: TaskInput) => Promise<unknown>) {
  return (task: FarmTask, spots: ReturnType<typeof withMarkers>) => saveTask(task, { task: task.task, ...spots }).then(
    () => { toast({ title: 'Markers saved.' }); },
    (cause: unknown) => { toast({ title: cause instanceof Error ? cause.message : 'Could not save the markers.' }); },
  );
}
