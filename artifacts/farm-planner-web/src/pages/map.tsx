import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useLocation, useSearch } from 'wouter';
import { aucklandDate, PLACE_GROUPS } from '@workspace/planner-rules';
import { FarmMap } from '@/components/farm-map';
import { PlannerShell, TaskDetailsDialog } from '@/components/farm-planner';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { MAP_JOBS, mapJobs, spotPins, type MapJobs } from '@/lib/map-jobs';
import { saveMarkers } from '@/lib/save-markers';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { hasTaskCoordinates } from '@/lib/task-map-links';

const SMALLEST = 320;

/** The room from an element down to the menu bar, or to the bottom of the window. */
function useRoomBelow() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(SMALLEST);
  useLayoutEffect(() => {
    const measure = () => {
      const element = ref.current;
      if (!element) return;
      const main = element.closest('.planner-main');
      const menu = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      setHeight(Math.max(SMALLEST, Math.floor(window.innerHeight - element.getBoundingClientRect().top - window.scrollY - menu)));
    };
    measure();
    window.addEventListener('resize', measure);
    // Something above the map, such as "Not saved yet", can come and go.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(document.body);
    return () => { window.removeEventListener('resize', measure); watch?.disconnect(); };
  }, []);
  return { ref, height };
}

/** The whole farm on one page, one tap from anywhere. */
export default function MapPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const member = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const activeIdentity = AUTH_DISABLED ? 'test-master' : userId ?? null;
  const me = member && member.clerkId === activeIdentity ? member : null;
  const scope = me?.clerkId ?? null;
  const isManager = me?.role === 'master';
  const offline = useOfflineFieldbook(true, scope);
  const places = usePlaces(Boolean(scope)).data ?? [];
  const tasks = useMemo(() => scope && offline.readyForScope ? offline.tasks : [], [scope, offline.readyForScope, offline.tasks]);
  const [openId, setOpenId] = useState<string | null>(null);

  // The choices sit in the address, so going back brings them up again.
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const asked = params.get('jobs') ?? '';
  const which = (asked in MAP_JOBS ? asked : 'week') as MapJobs;
  const place = places.find((item) => item.id === params.get('place'));
  const choose = (key: 'jobs' | 'place', value: string) => {
    if (value) params.set(key, value); else params.delete(key);
    navigate(params.size ? `/map?${params}` : '/map', { replace: true });
  };

  const today = aucklandDate(new Date());
  const { pins, unplaced } = useMemo(() => {
    const jobs = mapJobs(tasks, which, today);
    const spots = spotPins(jobs);
    return { pins: spots, unplaced: jobs.filter((job) => !hasTaskCoordinates(job)).length };
  }, [tasks, which, today]);
  const groups = useMemo(() => PLACE_GROUPS.map((group) => ({
    group, places: places.filter((item) => item.group === group && item.latitude !== null && item.longitude !== null).sort((a, b) => a.name.localeCompare(b.name, 'en-NZ', { numeric: true })),
  })).filter((item) => item.places.length), [places]);
  const { ref, height } = useRoomBelow();
  const open = tasks.find((task) => task.id === openId);
  const field = 'min-h-11 w-full min-w-0 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 text-base';
  return (
    <PlannerShell loadSourceQuery={false}>
      <h1 className="sr-only">Farm map</h1>
      <div className="flex flex-wrap items-center gap-2 p-2">
        <label className="min-w-0 flex-1 sm:max-w-60"><span className="sr-only">Jobs on the map</span>
          <select value={which} onChange={(event) => choose('jobs', event.target.value)} className={field}>
            {Object.entries(MAP_JOBS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 flex-1 sm:max-w-80"><span className="sr-only">Go to a place</span>
          <select value={place?.id ?? ''} onChange={(event) => choose('place', event.target.value)} className={field}>
            <option value="">Go to a place</option>
            {groups.map((item) => <optgroup key={item.group} label={item.group}>{item.places.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</optgroup>)}
          </select>
        </label>
        {unplaced > 0 && <p role="status" className="w-full text-xs text-[hsl(var(--muted-foreground))] sm:w-auto">{unplaced} {unplaced === 1 ? 'job has' : 'jobs have'} no place on the map yet.</p>}
      </div>
      <div ref={ref}>
        <FarmMap page pins={pins} job={place ? { task: '', placeIds: [place.id], latitude: place.latitude, longitude: place.longitude } : undefined} onOpen={setOpenId} workLinks height={height} />
      </div>
      <TaskDetailsDialog task={open} places={places} noteScope={scope} isHarnold={isManager} onClose={() => setOpenId(null)}
        onMarkers={isManager ? saveMarkers(offline.saveTask) : undefined}
        onEdit={isManager ? (job) => navigate(`/tasks?edit=${encodeURIComponent(job.id)}`) : undefined} />
    </PlannerShell>
  );
}
