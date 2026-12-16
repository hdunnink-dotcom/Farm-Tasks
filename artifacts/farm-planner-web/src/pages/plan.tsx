import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { ConflictNotice, ErrorState, PageHeader, PlannerShell, RetryPendingChangesButton, SyncNotice, TaskDetailsDialog } from '@/components/farm-planner';
import { PlanView } from '@/components/plan/plan-view';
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

  // Roll over to the new day if the page is left open past midnight.
  useEffect(() => {
    const timer = window.setInterval(() => setToday(aucklandDate(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = accountScope && offline.readyForScope ? offline.tasks : [];
  const isHarnold = member?.role === 'master';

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
              onOpen={(task) => setDetailTask(task)}
            />
          )}
      </div>
      <TaskDetailsDialog task={detailTask} onClose={() => setDetailTask(undefined)} />
    </PlannerShell>
  );
}
