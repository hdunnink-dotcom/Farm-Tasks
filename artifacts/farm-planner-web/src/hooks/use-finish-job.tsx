import { useState } from 'react';
import type { TaskSave } from '@/lib/offline-fieldbook';
import { useStock as postStockUsed, type FarmTask } from '@workspace/api-client-react';
import { HoursSheet, PartlyDoneSheet, SkipSheet, type StockUsed } from '@/components/plan/finish-sheets';
import { SpraySkipSheet } from '@/components/plan/spray-skip-sheet';
import { usePlaces } from '@/hooks/use-places';
import { useSpraySetup } from '@/hooks/use-spray-setup';
import { useSprayPlan } from '@/hooks/use-spray-plan';
import { EMPTY_SPRAY_SETUP } from '@/lib/spray-mix';
import { daysBetween, isSprayJob, shiftDates, withOwnJobs } from '@/lib/spray-plan';
import { DEFAULT_WORK_DAYS, partlyDoneChoice, taskDays } from '@workspace/planner-rules';
import { useHours } from '@/hooks/use-hours';
import { useSprayRecords } from '@/hooks/use-spray-records';
import { STOCK_QUERY_KEY, useStock } from '@/hooks/use-stock';
import { useQueryClient } from '@tanstack/react-query';
import { JobRecord } from '@/components/spray/job-record';
import { clearSprayProgress } from '@/lib/spray-progress';
import { toast } from '@/hooks/use-toast';
import { forgetStart } from '@/lib/job-start';
import { startDayForHours, suggestedHoursFor } from '@/lib/my-hours';

type Finishing = { task: FarmTask; mode: 'done' | 'hours'; suggested: number | null };
type Partly = { task: FarmTask; hours: number | null; date: string; stockUsed: StockUsed[] };

/** Done with hours, Add my hours and Skip job, shared by Home and Plan. */
export function useFinishJob({ scope, online, refresh, today, saveTask, myPin, onFinished, tasks = [], isHarnold = false, workDays }: {
  scope: string | null;
  online: boolean;
  refresh: () => unknown;
  today: string;
  saveTask: (task: FarmTask, input: TaskSave) => Promise<unknown>;
  myPin?: { taskId: string; pinnedAt: string };
  onFinished?: (task: FarmTask) => void;
  /** The job list, for the spray overview when a spray is skipped. */
  tasks?: FarmTask[];
  /** Harnold's moves need no check; crew moves go to him. */
  isHarnold?: boolean;
  /** My work days, for "Next working day" on Partly done. */
  workDays?: number[];
}) {
  const [finishing, setFinishing] = useState<Finishing | null>(null);
  const [skipping, setSkipping] = useState<FarmTask | null>(null);
  const [partly, setPartly] = useState<Partly | null>(null);
  const [sprayMoving, setSprayMoving] = useState<FarmTask | null>(null);
  const setup = useSpraySetup(Boolean(scope)).data ?? EMPTY_SPRAY_SETUP;
  const places = usePlaces(Boolean(scope)).data ?? [];
  const crewSprays = useSprayPlan(Boolean(scope) && online).data ?? [];
  const [recording, setRecording] = useState<{ task: FarmTask; date: string } | null>(null);
  const hours = useHours(scope, online, refresh);
  const sprayRecords = useSprayRecords(scope, online, refresh);
  const stock = useStock(Boolean(scope)).data?.items ?? [];
  const queryClient = useQueryClient();
  const failed = (fallback: string) => (cause: unknown) => toast({ title: cause instanceof Error ? cause.message : fallback });

  const done = (task: FarmTask) => setFinishing({ task, mode: 'done', suggested: suggestedHoursFor(task.id, myPin, Date.now()) });
  const addHours = (task: FarmTask) => setFinishing({ task, mode: 'hours', suggested: null });
  const skip = (task: FarmTask) => (isSprayJob(task) ? setSprayMoving(task) : setSkipping(task));
  const skipWith = (task: FarmTask, reason: string) => {
    forgetStart(task.id);
    void saveTask(task, { task: task.task, done: true, skipReason: reason }).then(() => toast({ title: 'Skipped. Harnold will check it.' }), failed('Could not skip the job.'));
  };
  /** The spray to its new day, and each later spray ticked by the same number of days: one save each. */
  const moveSprays = (task: FarmTask, date: string, also: FarmTask[]) => {
    const from = taskDays(task)[0] ?? date;
    const shift = daysBetween(from, date);
    const moves = [task, ...also].map((job) => {
      const days = job.id === task.id && !taskDays(job).length ? [date] : shiftDates(taskDays(job), shift);
      return saveTask(job, { task: job.task, scheduledDates: days, calendarStart: days[0] });
    });
    void Promise.allSettled(moves).then((results) => {
      const failures = results.filter((result) => result.status === 'rejected').length;
      toast({ title: failures ? `Could not move ${failures} ${failures === 1 ? 'spray' : 'sprays'}.` : !isHarnold ? 'Sent. Harnold will check the move.' : moves.length > 1 ? `Moved ${moves.length} sprays.` : 'Spray moved.' });
    });
  };
  const postStock = (taskId: string, stockUsed: StockUsed[]) => {
    if (!stockUsed.length) return;
    postStockUsed({ taskId, items: stockUsed }).then(
      () => { void queryClient.invalidateQueries({ queryKey: STOCK_QUERY_KEY }); },
      () => toast({ title: 'Could not save the stock used. Tell Harnold.' }),
    );
  };
  /** Partly done: my hours and stock as for Done, the job stays open and carries on. */
  const savePartly = ({ task, hours: worked, date, stockUsed }: Partly, carryOn: string, note: string, next?: true) => {
    if (worked !== null) hours.record({ taskId: task.id, title: task.task, date, hours: worked });
    postStock(task.id, stockUsed);
    forgetStart(task.id);
    // A spray still needs its BioGro record for what was sprayed today.
    if ((task.mix?.length ?? 0) > 0) setRecording({ task, date });
    void saveTask(task, { task: task.task, partlyDone: next ? { day: date, carryOn, note, next } : { day: date, carryOn, note } }).then(
      () => toast({ title: isHarnold ? 'Saved.' : 'Saved. Harnold will check it.' }),
      failed('Could not save the job.'),
    );
  };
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
          stock={stock}
          onSave={(worked, date, stockUsed) => {
            const { task, mode } = finishing;
            setFinishing(null);
            if (worked !== null) hours.record({ taskId: task.id, title: task.task, date, hours: worked });
            if (mode === 'hours') { toast({ title: 'Hours saved.' }); return; }
            forgetStart(task.id);
            onFinished?.(task);
            if ((task.mix?.length ?? 0) > 0) setRecording({ task, date });
            postStock(task.id, stockUsed);
            void saveTask(task, { task: task.task, done: true }).then(() => toast({ title: 'Done.' }), failed('Could not mark the job done.'));
          }}
          onPartly={(worked, date, stockUsed) => {
            setPartly({ task: finishing.task, hours: worked, date, stockUsed });
            setFinishing(null);
          }}
        />
      )}
      {partly && (
        <PartlyDoneSheet
          task={partly.task}
          today={today}
          choice={partlyDoneChoice(partly.task, today, workDays?.length ? workDays : DEFAULT_WORK_DAYS)}
          onClose={() => setPartly(null)}
          onSave={({ carryOn, note, next }) => {
            const current = partly;
            setPartly(null);
            savePartly(current, carryOn, note, next);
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
            skipWith(task, reason);
          }}
        />
      )}
      {sprayMoving && (
        <SpraySkipSheet
          task={sprayMoving}
          tasks={tasks.some((item) => item.id === sprayMoving.id) ? tasks : [sprayMoving, ...tasks]}
          planned={withOwnJobs(crewSprays, tasks.some((item) => item.id === sprayMoving.id) ? tasks : [sprayMoving, ...tasks])}
          places={places}
          setup={setup}
          today={today}
          isHarnold={isHarnold}
          onClose={() => setSprayMoving(null)}
          onSkip={(task, reason) => { setSprayMoving(null); skipWith(task, reason); }}
          onMove={(task, date, also) => { setSprayMoving(null); moveSprays(task, date, also); }}
        />
      )}
    </>
  );

  return { done, addHours, skip, recordInput, sheets };
}
