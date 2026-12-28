import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useLocation, useSearch } from 'wouter';
import { aucklandDate, PLACE_GROUPS } from '@workspace/planner-rules';
import { FarmMap } from '@/components/farm-map';
import { PlannerShell, TaskDetailsDialog } from '@/components/farm-planner';
import { MapPrintSheet } from '@/components/map-print-sheet';
import { PlantingTable } from '@/components/field/planting-table';
import { PlantingsView } from '@/components/field/plantings-view';
import { usePinMover } from '@/components/pin-mover';
import { TrapsView } from '@/components/field/traps-view';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { activeIdentity } from '@/lib/view-as';
import { isRegularJob, keepRegularJobs, MAP_JOBS, mapJobs, movedJobs, regularJobsKept, spotPins, type MapJobs } from '@/lib/map-jobs';
import type { MapPicture } from '@/lib/map-picture';
import { saveMarkers } from '@/lib/save-markers';
import { useOfflineFieldbook } from '@/lib/offline-fieldbook';
import { hasTaskCoordinates } from '@/lib/task-map-links';

const SMALLEST = 320;
/** What the map is about. Hand release, planting and traps have their own list. */
const VIEWS = { jobs: 'Jobs', release: 'Hand release', planting: 'Planting', traps: 'Traps', orchard: 'Orchard' };
type View = keyof typeof VIEWS;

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

/** Waits for the picture, and for full screen to close, or the paper stays white. */
function printWhenReady() {
  let stopped = false;
  void Promise.all([...document.querySelectorAll<HTMLImageElement>('.map-print img')].map((image) => image.decode?.().catch(() => undefined)))
    .then(() => new Promise((resolve) => setTimeout(resolve, document.fullscreenElement ? 600 : 50)))
    .then(() => { if (!stopped) window.print(); });
  return () => { stopped = true; };
}

/** The whole farm on one page, one tap from anywhere. */
export default function MapPage() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const member = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const identity = activeIdentity(userId);
  const me = member && member.clerkId === identity ? member : null;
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
  const wanted = params.get('show') ?? '';
  const view = (wanted in VIEWS || wanted === 'check' || wanted === 'table' ? wanted : 'jobs') as View | 'check' | 'table';
  // The checks belong to hand release, and the table to planting.
  const shownView: View = view === 'check' ? 'release' : view === 'table' ? 'planting' : view;
  const choose = (key: 'jobs' | 'place' | 'show', value: string) => {
    if (value) params.set(key, value); else params.delete(key);
    navigate(params.size ? `/map?${params}` : '/map', { replace: true });
  };

  const today = aucklandDate(new Date());
  const orchard = view === 'orchard';
  const onJobs = view === 'jobs' || orchard;
  const [regular, setRegular] = useState(regularJobsKept);
  const { jobs, pins, unplaced, hidden } = useMemo(() => {
    const inTime = mapJobs(tasks, which, today);
    const jobs = inTime.filter((job) => (orchard ? job.group === 'Orchards' : regular || !isRegularJob(job)));
    return { jobs, pins: spotPins(jobs), unplaced: jobs.filter((job) => !hasTaskCoordinates(job)).length, hidden: orchard ? 0 : inTime.length - jobs.length };
  }, [tasks, which, today, orchard, regular]);
  const hiddenText = `${hidden} regular ${hidden === 1 ? 'job' : 'jobs'}`;

  const [picture, setPicture] = useState<MapPicture | null>(null);
  // The page's own choices may change after printing, and then the paper no longer fits.
  useEffect(() => setPicture(null), [which, view, regular]);
  useEffect(() => { if (picture) return printWhenReady(); return undefined; }, [picture]);
  const mover = usePinMover({
    pins, allowed: isManager,
    onSave: async (moves) => { for (const { task, spots } of movedJobs(jobs, moves, new Date().toISOString())) await offline.saveTask(task, { task: task.task, ...spots }); },
  });
  const groups = useMemo(() => PLACE_GROUPS.map((group) => ({
    group, places: places.filter((item) => item.group === group && item.latitude !== null && item.longitude !== null).sort((a, b) => a.name.localeCompare(b.name, 'en-NZ', { numeric: true })),
  })).filter((item) => item.places.length), [places]);
  const { ref, height } = useRoomBelow();
  const open = tasks.find((task) => task.id === openId);
  const field = 'min-h-11 w-full min-w-0 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 text-base';
  return (
    <PlannerShell loadSourceQuery={false}>
      <h1 className="sr-only">Farm map</h1>
      <div role="group" aria-label="What the map shows" className="flex gap-1 px-2 pt-2 sm:max-w-xl">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button key={key} type="button" aria-pressed={shownView === key} onClick={() => choose('show', key === 'jobs' ? '' : key)}
            className={`min-h-11 flex-auto rounded-lg border px-2 text-sm font-semibold ${shownView === key ? 'border-transparent bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]'}`}>{VIEWS[key]}</button>
        ))}
      </div>
      {onJobs ? <div className="flex flex-wrap items-center gap-2 p-2">
        <label className="min-w-0 flex-1 sm:max-w-60"><span className="sr-only">Jobs on the map</span>
          <select value={which} disabled={mover.moving} onChange={(event) => choose('jobs', event.target.value)} className={field}>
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
        {hidden > 0 && <p className="w-full text-xs text-[hsl(var(--muted-foreground))] sm:w-auto">{hiddenText} hidden.</p>}
      </div> : <div className="h-2" />}
      <div ref={ref}>
        {onJobs && <FarmMap page {...mover.map} toggle={orchard || mover.moving ? undefined : { label: 'Regular jobs', on: regular, onClick: () => { keepRegularJobs(!regular); setRegular(!regular); } }} onPrint={mover.moving ? undefined : setPicture} job={place ? { task: '', placeIds: [place.id], latitude: place.latitude, longitude: place.longitude } : undefined} onOpen={setOpenId} workLinks height={height} />}
        {me && (view === 'release' || view === 'check' || view === 'planting') && (
          <PlantingsView key={shownView} view={view} onView={(next) => choose('show', next)} scope={me.clerkId} myName={me.displayName ?? ''} isManager={isManager} tasks={tasks} places={places} height={height} today={today} onOpenJob={setOpenId} onSaveTask={offline.saveTask} />
        )}
        {me && view === 'table' && <PlantingTable scope={me.clerkId} myName={me.displayName ?? ''} places={places} today={today} height={height} onView={(next) => choose('show', next)} />}
        {me && view === 'traps' && <TrapsView scope={me.clerkId} myName={me.displayName ?? ''} isManager={isManager} height={height} today={today} />}
      </div>
      {picture && <MapPrintSheet title={`${orchard ? 'Orchard jobs' : 'Jobs'}: ${MAP_JOBS[which]}${place ? `, ${place.name}` : ''}`} note={hidden ? `${hiddenText} left out` : ''} jobs={jobs} today={today} picture={picture} />}
      <TaskDetailsDialog task={open} places={places} noteScope={scope} isHarnold={isManager} onClose={() => setOpenId(null)}
        onMarkers={isManager ? saveMarkers(offline.saveTask) : undefined}
        onEdit={isManager ? (job) => navigate(`/jobs?edit=${encodeURIComponent(job.id)}`) : undefined} />
    </PlannerShell>
  );
}
