import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { ConflictNotice, ErrorState, PageHeader, PlannerShell, RetryPendingChangesButton, SyncNotice, TaskDetailsDialog } from '@/components/farm-planner';
import { PlanView, peopleFrom, type PlanViewMode } from '@/components/plan/plan-view';
import { MoveSheet } from '@/components/plan/move-sheet';
import { FailedChanges, RefusedMoves } from '@/components/plan/failed-changes';
import { CrewWeatherForecast } from '@/components/crew-weather-forecast';
import { PlanTabs } from '@/components/plan/plan-tabs';
import { PinPanel } from '@/components/plan/pin-panel';
import { ClockCard } from '@/components/clock/clock-card';
import { RemindersAsk } from '@/components/clock/reminders';
import { DoingNow } from '@/components/doing-now';
import { useDoingNow } from '@/hooks/use-doing-now';
import { useFinishJob } from '@/hooks/use-finish-job';
import { canAddMyHours } from '@/lib/my-hours';
import { needsSprayRecord } from '@/lib/spray-record';
import { usePins } from '@/hooks/use-pins';
import { useNeedsYouCount } from '@/hooks/use-moves';
import { Link, useSearch } from 'wouter';
import { TaskFormDialog } from '@/components/task-form-dialog';
import { useWorkers } from '@/hooks/use-workers';
import { cardFromDate, copyInput } from '@/lib/plan-moves';
import { usePlanActions } from '@/hooks/use-plan-actions';
import { useShopping } from '@/hooks/use-shopping';
import { toBuyByJob } from '@/lib/shopping-groups';
import { ToBuyCounts } from '@/components/plan/to-buy';
import { useRainyDays } from '@/hooks/use-rainy-days';
import { toast } from '@/hooks/use-toast';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { activeIdentity } from '@/lib/view-as';
import { saveMarkers } from '@/lib/save-markers';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { useSavedMixes, useSpraySetup } from '@/hooks/use-spray-setup';
import { useWindowWidth } from '@/hooks/use-window-width';

export default function PlanPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const canReadTasks = AUTH_DISABLED || (isLoaded && isSignedIn);
  const memberQuery = useMe(canReadTasks);
  const identity = activeIdentity(userId);
  const member = memberQuery.data?.clerkId === identity ? memberQuery.data : null;
  const accountScope = member?.clerkId ?? null;
  const offline = useOfflineFieldbook(true, accountScope);
  const width = useWindowWidth();
  const viewParam = new URLSearchParams(useSearch()).get('view');
  const initialView: PlanViewMode = viewParam === 'day' || viewParam === 'month' ? viewParam : 'week';
  const [today, setToday] = useState(() => aucklandDate(new Date()));
  const [detail, setDetail] = useState<{ taskId: string; date: string | null } | null>(null);
  const [moving, setMoving] = useState<{ taskId: string; fromDate: string | null; mode?: 'move' | 'copy' } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Roll over to the new day if the page is left open past midnight.
  useEffect(() => {
    const timer = window.setInterval(() => setToday(aucklandDate(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = accountScope && offline.readyForScope ? offline.tasks : [];
  const isHarnold = member?.role === 'master';
  const names = useMemo(() => peopleFrom(tasks), [tasks]);
  // Harnold sees the whole team's days; crew only know their own, the rest use the farm's days.
  const team = useWorkers(isHarnold).data;
  const workDaysById = useMemo(() => {
    const byId: Record<string, number[]> = {};
    for (const worker of team ?? []) if (worker.workDays?.length) byId[worker.clerkId] = worker.workDays;
    if (member?.workDays?.length) byId[member.clerkId] = member.workDays;
    return byId;
  }, [team, member]);
  const shopping = useShopping(accountScope).list;
  const toBuy = useMemo(() => toBuyByJob(shopping.items), [shopping]);
  const rainyDays = useRainyDays(Boolean(member));
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const getTask = useCallback((id: string) => tasksRef.current.find((task) => task.id === id), []);
  const actions = usePlanActions({ saveTask: offline.saveTask, refresh: offline.refresh, online: offline.online, getTask });
  const movingTask = moving ? tasks.find((task) => task.id === moving.taskId) : undefined;
  const detailTask = detail ? tasks.find((task) => task.id === detail.taskId) : undefined;
  const editingTask = editingId ? tasks.find((task) => task.id === editingId) : undefined;
  const workers = team ?? [];
  const places = usePlaces(Boolean(member)).data ?? [];
  const savedMixes = useSavedMixes(isHarnold).data;
  const sprayProducts = useSpraySetup(isHarnold).data?.products;
  const pins = usePins(Boolean(member)).data ?? [];
  const myPin = member ? pins.find((pin) => pin.memberId === member.clerkId) : undefined;
  const needsYou = useNeedsYouCount(member?.isHarnold === true, isHarnold);
  const finish = useFinishJob({ scope: accountScope, online: offline.online, refresh: offline.refresh, today, saveTask: offline.saveTask, myPin, tasks: offline.tasks, isHarnold, workDays: member?.workDays });
  const doingNow = useDoingNow(offline, member, today);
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
        <PlanTabs isHarnold={member?.isHarnold === true} />
        {member && <ClockCard key={member.clerkId} me={member} today={today} tasks={tasks} />}
        {member && <RemindersAsk me={member} />}
        {member && (
          <div className="mb-3 max-w-md">
            <DoingNow places={places} onStart={async (what, where) => { const task = await doingNow(what, where); setDetail({ taskId: task.id, date: today }); }} />
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <SyncNotice syncing={offline.syncing} message={!offline.online ? `Offline · ${offline.pendingCount} pending` : undefined} />
          <RetryPendingChangesButton pendingCount={offline.pendingCount} syncing={offline.syncing} onRetry={async () => { await offline.retryPendingChanges(); }} testId="button-retry-pending-plan" />
        </div>
        {isHarnold && needsYou > 0 && (
          <Link href="/needs-you" data-testid="link-needs-you" className="mb-3 inline-flex lg:hidden min-h-11 items-center rounded-xl bg-[hsl(42_74%_88%)] px-3 text-sm font-semibold">Needs you: {needsYou}</Link>
        )}
        <RefusedMoves moves={offline.refusedMoves ?? []} onDismiss={offline.dismissRefusedMove} />
        <FailedChanges failed={offline.failedMutations ?? []} onDiscard={(id) => void offline.discardMutation(id)} />
        {offline.conflicts?.length ? <ConflictNotice conflicts={offline.conflicts} onResolve={(conflict, choice) => void offline.resolveConflict(conflict, choice)} /> : null}
        {offline.syncError && !tasks.length
          ? <ErrorState onRetry={() => void offline.refresh()} message={offline.syncError} />
          : member && (
            <>
            <PinPanel pins={pins} tasks={tasks} myId={member.clerkId} isHarnold={isHarnold} onToggleStep={toggleStep} onUnpin={() => void actions.unpin()} onOpen={(task) => setDetail({ taskId: task.id, date: cardFromDate(task, today) })} />
            <ToBuyCounts.Provider value={toBuy}>
            <PlanView
              key={member.clerkId}
              tasks={tasks}
              isHarnold={isHarnold}
              myId={member.clerkId}
              today={today}
              width={width}
              onOpen={(task, date) => setDetail({ taskId: task.id, date: date ?? cardFromDate(task, today) })}
              initialView={initialView}
              aboveGrid={<PlanWeather />}
              pinnedTaskId={myPin?.taskId}
              rainyDays={rainyDays}
              workDaysById={workDaysById}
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
            </ToBuyCounts.Provider>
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
          workDaysById={workDaysById}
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
        noteScope={accountScope}
        places={places}
        onClose={() => setDetail(null)}
        isHarnold={isHarnold}
        onToggleStep={toggleStep}
        pinned={Boolean(detailTask && myPin?.taskId === detailTask.id)}
        onPin={(task) => void actions.pin(task.id)}
        onUnpin={() => void actions.unpin()}
        onDone={(task) => { setDetail(null); finish.done(task); }}
        onAddHours={detailTask && member && canAddMyHours(detailTask, member.clerkId) ? (task) => { setDetail(null); finish.addHours(task); } : undefined}
        onRecordInput={detailTask && accountScope && needsSprayRecord(detailTask, accountScope) ? (task) => { setDetail(null); finish.recordInput(task); } : undefined}
        onReopen={(task) => void offline.saveTask(task, { task: task.task, done: false }).then(() => toast({ title: 'Back on the list.' }), failed('Could not reopen the job.'))}
        myId={member?.clerkId}
        onMarkers={saveMarkers(offline.saveTask)}
        workers={workers}
        onAssign={(task, assigneeIds, assigneeNames) => void offline.saveTask(task, { task: task.task, assigneeIds, assigneeNames }).then(() => toast({ title: 'People saved.' }), failed('Could not save the people.'))}
        onUrgency={(task, urgency) => void offline.saveTask(task, { task: task.task, urgency }).catch(failed('Could not change the priority.'))}
        onSkip={(task) => { setDetail(null); finish.skip(task); }}
        onMove={(task) => { setMoving({ taskId: task.id, fromDate: detail?.date ?? cardFromDate(task, today) }); setDetail(null); }}
        onCopy={(task) => { setMoving({ taskId: task.id, fromDate: detail?.date ?? null, mode: 'copy' }); setDetail(null); }}
        onEdit={(task) => { setDetail(null); setEditingId(task.id); }}
        onDelete={(task) => {
          if (!window.confirm(`Delete "${task.task}"?`)) return;
          setDetail(null);
          void offline.removeTask(task).then(() => toast({ title: 'Deleted.' }), failed('Could not delete the job.'));
        }}
      />
      {finish.sheets}
      {member && (
        <TaskFormDialog
          open={Boolean(editingTask)}
          task={editingTask}
          onClose={() => setEditingId(null)}
          onSave={async (draft) => { if (editingTask) await offline.saveTask(editingTask, draft); setEditingId(null); }}
          workers={workers}
          canAssign={isHarnold}
          places={places}
          sprayProducts={sprayProducts} savedMixes={savedMixes}
        />
      )}
    </PlannerShell>
  );
}

/** Rain and wind by day; tap a day for the hours. Remembers whether you had it open. */
function PlanWeather() {
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem('plan-weather') === 'open'; } catch { return false; }
  });
  return (
    <details open={open} onToggle={(event) => {
      const now = event.currentTarget.open;
      setOpen(now);
      try { window.localStorage.setItem('plan-weather', now ? 'open' : 'closed'); } catch { /* private window */ }
    }} className="min-w-0 rounded-xl border border-[hsl(var(--border))] px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Weather: rain and wind</summary>
      {open && <div className="pb-3"><CrewWeatherForecast enabled /></div>}
    </details>
  );
}
