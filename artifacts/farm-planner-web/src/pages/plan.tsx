import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { ConflictNotice, ErrorState, PageHeader, PlannerShell, RetryPendingChangesButton, SyncNotice, TaskDetailsDialog } from '@/components/farm-planner';
import { PlanView, peopleFrom } from '@/components/plan/plan-view';
import { MoveSheet } from '@/components/plan/move-sheet';
import { FailedChanges } from '@/components/plan/failed-changes';
import { usePlanActions } from '@/hooks/use-plan-actions';
import { useRainyDays } from '@/hooks/use-rainy-days';
import { toast } from '@/hooks/use-toast';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { useMe } from '@/hooks/use-me';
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
  const [today, setToday] = useState(() => aucklandDate(new Date()));
  const [detailTask, setDetailTask] = useState<FarmTask | undefined>();
  const [moving, setMoving] = useState<{ taskId: string; fromDate: string | null } | null>(null);

  // Roll over to the new day if the page is left open past midnight.
  useEffect(() => {
    const timer = window.setInterval(() => setToday(aucklandDate(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = accountScope && offline.readyForScope ? offline.tasks : [];
  const isHarnold = member?.role === 'master';
  const names = useMemo(() => peopleFrom(tasks), [tasks]);
  const rainyDays = useRainyDays(Boolean(member));
  const actions = usePlanActions({ saveTask: offline.saveTask, refresh: offline.refresh, online: offline.online });
  const movingTask = moving ? tasks.find((task) => task.id === moving.taskId) : undefined;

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
        <FailedChanges failed={offline.failedMutations ?? []} onDiscard={(id) => void offline.discardMutation(id)} />
        {offline.conflicts?.length ? <ConflictNotice conflicts={offline.conflicts} onResolve={(conflict, choice) => void offline.resolveConflict(conflict, choice)} /> : null}
        {offline.syncError && !tasks.length
          ? <ErrorState onRetry={() => void offline.refresh()} message={offline.syncError} />
          : member && (
            <PlanView
              key={member.clerkId}
              tasks={tasks}
              isHarnold={isHarnold}
              myId={member.clerkId}
              today={today}
              width={width}
              onOpen={(task, date) => setMoving({ taskId: task.id, fromDate: date ?? null })}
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
          onOpenCard={() => { setMoving(null); setDetailTask(movingTask); }}
          onPick={(date) => { setMoving(null); void actions.moveJob(movingTask, moving.fromDate, date); }}
        />
      )}
      <TaskDetailsDialog task={detailTask} onClose={() => setDetailTask(undefined)} />
    </PlannerShell>
  );
}
