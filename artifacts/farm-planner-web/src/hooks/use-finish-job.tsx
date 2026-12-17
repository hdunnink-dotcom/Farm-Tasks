import { useState } from 'react';
import type { FarmTask, TaskInput } from '@workspace/api-client-react';
import { HoursSheet, SkipSheet } from '@/components/plan/finish-sheets';
import { useHours } from '@/hooks/use-hours';
import { useSprayRecords } from '@/hooks/use-spray-records';
import { JobRecord } from '@/components/spray/job-record';
import { clearSprayProgress } from '@/lib/spray-progress';
import { toast } from '@/hooks/use-toast';
import { forgetStart } from '@/lib/job-start';
import { startDayForHours, suggestedHoursFor } from '@/lib/my-hours';

type Finishing = { task: FarmTask; mode: 'done' | 'hours'; suggested: number | null };

/** Done with hours, Add my hours and Skip job, shared by Home and Plan. */
export function useFinishJob({ scope, online, refresh, today, saveTask, myPin, onFinished }: {
  scope: string | null;
  online: boolean;
  refresh: () => unknown;
  today: string;
  saveTask: (task: FarmTask, input: TaskInput & { skipReason?: string }) => Promise<unknown>;
  myPin?: { taskId: string; pinnedAt: string };
  onFinished?: (task: FarmTask) => void;
}) {
  const [finishing, setFinishing] = useState<Finishing | null>(null);
  const [skipping, setSkipping] = useState<FarmTask | null>(null);
  const [recording, setRecording] = useState<{ task: FarmTask; date: string } | null>(null);
  const hours = useHours(scope, online, refresh);
  const sprayRecords = useSprayRecords(scope, online, refresh);
  const failed = (fallback: string) => (cause: unknown) => toast({ title: cause instanceof Error ? cause.message : fallback });

  const done = (task: FarmTask) => setFinishing({ task, mode: 'done', suggested: suggestedHoursFor(task.id, myPin, Date.now()) });
  const addHours = (task: FarmTask) => setFinishing({ task, mode: 'hours', suggested: null });
  const skip = (task: FarmTask) => setSkipping(task);
  /** "Record input" on a done spray job with no record yet. */
  const recordInput = (task: FarmTask) => setRecording({ task, date: today });

  const sheets = (
    <>
      {finishing && (
        <HoursSheet
          task={finishing.task}
          mode={finishing.mode}
          suggested={finishing.suggested}
          today={today}
          day={startDayForHours(finishing.task, finishing.mode, today)}
          onClose={() => setFinishing(null)}
          onSave={(worked, date) => {
            const { task, mode } = finishing;
            setFinishing(null);
            if (worked !== null) hours.record({ taskId: task.id, date, hours: worked });
            if (mode === 'hours') { toast({ title: 'Hours saved.' }); return; }
            forgetStart(task.id);
            onFinished?.(task);
            if ((task.mix?.length ?? 0) > 0) setRecording({ task, date });
            void saveTask(task, { task: task.task, done: true }).then(() => toast({ title: 'Done.' }), failed('Could not mark the job done.'));
          }}
        />
      )}
      {recording && (
        <JobRecord
          task={recording.task}
          date={recording.date}
          onClose={() => setRecording(null)}
          onSave={(input) => {
            setRecording(null);
            sprayRecords.record(input);
            clearSprayProgress(input.taskId);
            toast({ title: 'BioGro record saved. Harnold will check it.' });
          }}
        />
      )}
      {skipping && (
        <SkipSheet
          task={skipping}
          onClose={() => setSkipping(null)}
          onSkip={(reason) => {
            const task = skipping;
            setSkipping(null);
            forgetStart(task.id);
            void saveTask(task, { task: task.task, done: true, skipReason: reason }).then(() => toast({ title: 'Skipped. Harnold will check it.' }), failed('Could not skip the job.'));
          }}
        />
      )}
    </>
  );

  return { done, addHours, skip, recordInput, sheets };
}
