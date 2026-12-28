import { useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useLocation, useSearch } from 'wouter';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell, TaskDetailsDialog } from '@/components/farm-planner';
import { FindView } from '@/components/find-view';
import { useFarmJobs } from '@/hooks/use-farm-jobs';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { AUTH_DISABLED } from '@/lib/auth-config';
import type { FindFilter } from '@/lib/find-jobs';
import { saveMarkers } from '@/lib/save-markers';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { withOwnJobs } from '@/lib/spray-plan';

const KEYS = ['text', 'kind', 'place', 'person', 'from', 'to'] as const;

/** Search through every farm job. */
export default function FindPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const member = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const activeIdentity = AUTH_DISABLED ? 'test-master' : userId ?? null;
  const me = member && member.clerkId === activeIdentity ? member : null;
  const scope = me?.clerkId ?? null;
  const isManager = me?.role === 'master';
  const offline = useOfflineFieldbook(true, scope);
  const places = usePlaces(Boolean(scope)).data ?? [];
  const farm = useFarmJobs(Boolean(me) && !isManager);
  const mine = useMemo(() => scope && offline.readyForScope ? offline.tasks : [], [scope, offline.readyForScope, offline.tasks]);
  // Managers already have every job. Crew get the farm's jobs from the server, with this phone's copy of their own.
  const jobs = useMemo(() => isManager ? mine : withOwnJobs(farm.data ?? [], mine), [isManager, farm.data, mine]);
  const [openId, setOpenId] = useState<string | null>(null);

  // The search sits in the address, so going back brings it up again.
  const [, navigate] = useLocation();
  const search = useSearch();
  const filter = useMemo(() => {
    const params = new URLSearchParams(search);
    return Object.fromEntries(KEYS.map((key) => [key, params.get(key) ?? ''])) as FindFilter;
  }, [search]);
  const onFilter = (change: Partial<FindFilter>) => {
    const next = { ...filter, ...change };
    const params = new URLSearchParams(KEYS.filter((key) => next[key]).map((key) => [key, next[key]]));
    navigate(params.size ? `/find?${params}` : '/find', { replace: true });
  };

  const loading = Boolean(scope) && !(isManager ? offline.readyForScope : farm.data || farm.isError);
  const note = loading ? 'Loading the jobs…'
    : !isManager && !farm.data ? 'No signal: only your own jobs show.' : undefined;
  const open = jobs.find((job) => job.id === openId);
  const own = Boolean(open) && (isManager || mine.some((job) => job.id === openId));
  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-[1600px] px-4 py-5 md:px-8 md:py-8">
        <div className="print:hidden"><PageHeader eyebrow="All jobs, planned and done" title="Find" /></div>
        <FindView jobs={jobs} places={places} today={aucklandDate(new Date())} showHours={isManager} filter={filter} onFilter={onFilter}
          onOpen={(job: FarmTask) => setOpenId(job.id)} onPrint={() => window.print()} note={note} />
      </div>
      <TaskDetailsDialog task={open} places={places} noteScope={own ? scope : null} isHarnold={isManager} onClose={() => setOpenId(null)}
        onMarkers={isManager ? saveMarkers(offline.saveTask) : undefined}
        onEdit={isManager ? (job) => navigate(`/tasks?edit=${encodeURIComponent(job.id)}`) : undefined} />
    </PlannerShell>
  );
}
