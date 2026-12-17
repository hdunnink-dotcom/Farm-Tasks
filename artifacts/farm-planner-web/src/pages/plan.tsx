import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { ConflictNotice, ErrorState, PageHeader, PlannerShell, RetryPendingChangesButton, SyncNotice, TaskDetailsDialog } from '@/components/farm-planner';
import { PlanView, peopleFrom, type PlanViewMode } from '@/components/plan/plan-view';
import { MoveSheet } from '@/components/plan/move-sheet';
import { FailedChanges, RefusedMoves } from '@/components/plan/failed-changes';
import { PinPanel } from '@/components/plan/pin-panel';
import { HoursSheet, SkipSheet } from '@/components/plan/finish-sheets';
import { useHours } from '@/hooks/use-hours';
import { canAddMyHours, suggestedHoursFor } from '@/lib/my-hours';
import { forgetStart } from '@/lib/job-start';
import { usePins } from '@/hooks/use-pins';
import { useNeedsYouCount } from '@/hooks/use-moves';
import { Link, useSearch } from 'wouter';
import { TaskFormDialog } from '@/components/task-form-dialog';
import { useWorkers } from '@/hooks/use-workers';
import { cardFromDate, copyInput } from '@/lib/plan-moves';
import { usePlanActions } from '@/hooks/use-plan-actions';
import { useRainyDays } from '@/hooks/use-rainy-days';
import { toast } from '@/hooks/use-toast';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { useWindowWidth } from '@/hooks/use-window-width';

export default function PlanPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const canReadTasks = AUTH_DISABLED || (isLoaded && isSignedIn);
  const memberQuery = useMe(canReadTasks);
  const activeIdentity = AUTH_DISABLED ? 'test-master' : userId ?? null;
  const member = memberQuery.data?.clerkId === activeIdentity ? memberQuery.data : null;
  const accountScope = member?.clerkId ?? null;
  const offline = useOfflineFieldbook(true, accountScope);
  const width = useWindowWidth();
  const viewParam = new URLSearchParams(useSearch()).get('view');
  const initialView: PlanViewMode = viewParam === 'day' || viewParam === 'month' ? viewParam : 'week';
  const [today, setToday] = useState(() => aucklandDate(new Date()));
  const [detail, setDetail] = useState<{ taskId: string; date: string | null } | null>(null);
  const [moving, setMoving] = useState<{ taskId: string; fromDate: string | null; mode?: 'move' | 'copy' } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<{ taskId: string; mode: 'done' | 'hours'; suggested: number | null } | null>(null);
  const [skippingId, setSkippingId] = useState<string | null>(null);

  // Roll over to the new day if the page is left open past midnight.
  useEffect(() => {
    const timer = window.setInterval(() => setToday(aucklandDate(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = accountScope && offline.readyForScope ? offline.tasks : [];
  const isHarnold = member?.role === 'master';
  const names = useMemo(() => peopleFrom(tasks), [tasks]);
  const rainyDays = useRainyDays(Boolean(member));
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const getTask = useCallback((id: string) => tasksRef.current.find((task) => task.id === id), []);
  const actions = usePlanActions({ saveTask: offline.saveTask, refresh: offline.refresh, online: offline.online, getTask });
  const movingTask = moving ? tasks.find((task) => task.id === moving.taskId) : undefined;
  const detailTask = detail ? tasks.find((task) => task.id === detail.taskId) : undefined;
  const editingTask = editingId ? tasks.find((task) => task.id === editingId) : undefined;
  const workers = useWorkers(isHarnold).data ?? [];
  const places = usePlaces(Boolean(member)).data ?? [];
  const pins = usePins(Boolean(member)).data ?? [];
  const myPin = member ? pins.find((pin) => pin.memberId === member.clerkId) : undefined;
  const needsYou = useNeedsYouCount(isHarnold);
  const hours = useHours(accountScope, offline.online, offline.refresh);
  const skippingTask = skippingId ? tasks.find((task) => task.id === skippingId) : undefined;
  const finishingTask = finishing ? tasks.find((task) => task.id === finishing.taskId) : undefined;
  const toggleStep = (task: FarmTask, stepId: string, done: boolean) => {
    void offline.saveTask(task, { task: task.task, subtasks: task.subtasks.map((step) => step.id === stepId ? { ...step, done } : step) }).catch(failed('Could not save the step.'));
  };
  const failed = (fallback: string) => (cause: unknown) => toast({ title: cause instanceof Error ? cause.message : fallback });

  return (
    <PlannerShell
      loadSourceQuery={false}
      syncStatus={{
        online: offline.online,
        syncing: offline.syncing,
        retrying: offline.retrying,
        pendingCount: offline.pendingCount,
        failedCount: offline.failedMutations?.length ?? 0,
        conflictCount: offline.conflicts?.length ?? 0,
        sourceUrl: offline.sourceUrl,
      }}
    >
      <div className="page-enter mx-auto w-full max-w-[3200px] px-3 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Plan" title={isHarnold ? 'Farm plan' : 'My week'} />
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <SyncNotice syncing={offline.syncing} message={!offline.online ? `Offline · ${offline.pendingCount} pending` : undefined} />
          <RetryPendingChangesButton pendingCount={offline.pendingCount} syncing={offline.syncing} onRetry={async () => { await offline.retryPendingChanges(); }} testId="button-retry-pending-plan" />
        </div>
        {isHarnold && needsYou > 0 && (
          <Link href="/needs-you" data-testid="link-needs-you" className="mb-3 inline-flex min-h-11 items-center rounded-xl bg-[hsl(42_74%_88%)] px-3 text-sm font-semibold">Needs you: {needsYou}</Link>
        )}
        <RefusedMoves moves={offline.refusedMoves ?? []} onDismiss={offline.dismissRefusedMove} />
        <FailedChanges failed={offline.failedMutations ?? []} onDiscard={(id) => void offline.discardMutation(id)} />
        {offline.conflicts?.length ? <ConflictNotice conflicts={offline.conflicts} onResolve={(conflict, choice) => void offline.resolveConflict(conflict, choice)} /> : null}
        {offline.syncError && !tasks.length
          ? <ErrorState onRetry={() => void offline.refresh()} message={offline.syncError} />
          : member && (
            <>
            <PinPanel pins={pins} tasks={tasks} myId={member.clerkId} isHarnold={isHarnold} onToggleStep={toggleStep} onUnpin={() => void actions.unpin()} onOpen={(task) => setDetail({ taskId: task.id, date: cardFromDate(task, today) })} />
            <PlanView
              key={member.clerkId}
              tasks={tasks}
              isHarnold={isHarnold}
              myId={member.clerkId}
              today={today}
              width={width}
              onOpen={(task, date) => setDetail({ taskId: task.id, date: date ?? cardFromDate(task, today) })}
              initialView={initialView}
              pinnedTaskId={myPin?.taskId}
              rainyDays={rainyDays}
              onBlocked={(reason) => toast({ title: reason })}
              onReorder={(date, order) => void actions.reorderDay(date, order)}
              onMove={async (task, from, to, order) => {
                if (!(await actions.moveJob(task, from, to))) return;
                // The new day only knows the job once the move reaches the server.
                if (order.length > 1) {
                  await offline.syncNow();
                  await actions.reorderDay(to, order);
                }
              }}
            />
            </>
          )}
      </div>
      {movingTask && moving && (
        <MoveSheet
          task={movingTask}
          fromDate={moving.fromDate}
          tasks={tasks}
          today={today}
          rainyDays={rainyDays}
          names={names}
          isHarnold={isHarnold}
          onClose={() => setMoving(null)}
          mode={moving.mode}
          onOpenCard={moving.mode === 'copy' ? undefined : () => { setMoving(null); setDetail({ taskId: movingTask.id, date: moving.fromDate }); }}
          onPick={(date) => {
            setMoving(null);
            if (moving.mode === 'copy') {
              void offline.saveTask(undefined, copyInput(movingTask, date)).then(() => toast({ title: 'Copied.' }), failed('Could not copy the job.'));
            } else {
              void actions.moveJob(movingTask, moving.fromDate, date);
            }
          }}
        />
      )}
      <TaskDetailsDialog
        task={detailTask}
        places={places}
        onClose={() => setDetail(null)}
        isHarnold={isHarnold}
        onToggleStep={toggleStep}
        pinned={Boolean(detailTask && myPin?.taskId === detailTask.id)}
        onPin={(task) => void actions.pin(task.id)}
        onUnpin={() => void actions.unpin()}
        onDone={(task) => {
          setDetail(null);
          setFinishing({ taskId: task.id, mode: 'done', suggested: suggestedHoursFor(task.id, myPin, Date.now()) });
        }}
        onAddHours={detailTask && member && canAddMyHours(detailTask, member.clerkId) ? (task) => {
          setDetail(null);
          setFinishing({ taskId: task.id, mode: 'hours', suggested: null });
        } : undefined}
        onSkip={(task) => { setDetail(null); setSkippingId(task.id); }}
        onMove={(task) => { setMoving({ taskId: task.id, fromDate: detail?.date ?? cardFromDate(task, today) }); setDetail(null); }}
        onCopy={(task) => { setMoving({ taskId: task.id, fromDate: detail?.date ?? null, mode: 'copy' }); setDetail(null); }}
        onEdit={(task) => { setDetail(null); setEditingId(task.id); }}
        onDelete={(task) => {
          if (!window.confirm(`Delete "${task.task}"?`)) return;
          setDetail(null);
          void offline.removeTask(task).then(() => toast({ title: 'Deleted.' }), failed('Could not delete the job.'));
        }}
      />
      {skippingTask && (
        <SkipSheet
          task={skippingTask}
          onClose={() => setSkippingId(null)}
          onSkip={(reason) => {
            const task = skippingTask;
            setSkippingId(null);
            forgetStart(task.id);
            void offline.saveTask(task, { task: task.task, done: true, skipReason: reason }).then(() => toast({ title: 'Skipped. Harnold will check it.' }), failed('Could not skip the job.'));
          }}
        />
      )}
      {finishing && finishingTask && (
        <HoursSheet
          task={finishingTask}
          mode={finishing.mode}
          suggested={finishing.suggested}
          onClose={() => setFinishing(null)}
          onSave={(worked) => {
            const task = finishingTask;
            setFinishing(null);
            if (worked !== null) hours.record({ taskId: task.id, date: today, hours: worked });
            if (finishing.mode === 'hours') { toast({ title: 'Hours saved.' }); return; }
            forgetStart(task.id);
            void offline.saveTask(task, { task: task.task, done: true }).then(() => toast({ title: 'Done.' }), failed('Could not mark the job done.'));
          }}
        />
      )}
      {isHarnold && (
        <TaskFormDialog
          open={Boolean(editingTask)}
          task={editingTask}
          onClose={() => setEditingId(null)}
          onSave={async (draft) => { if (editingTask) await offline.saveTask(editingTask, draft); setEditingId(null); }}
          workers={workers}
          canAssign
          places={places}
        />
      )}
    </PlannerShell>
  );
}
