import { useMemo, useState } from 'react';
import type { FarmTask, Place, PlantCount, PlantMark, PlantMarkInput, TaskInput } from '@workspace/api-client-react';
import { CHECK_NEEDS, checkRound, plantedMark, geometryBounds, isCheckNeed, type CheckNeed, type CheckState, type MapFeature, type PlantingPlan, type ReleaseState } from '@workspace/planner-rules';
import { FarmMap } from '@/components/farm-map';
import { usePlantingPlan, usePlantings } from '@/hooks/use-field-log';
import { useMapLayers } from '@/hooks/use-map-layers';
import { toast } from '@/hooks/use-toast';
import { areaColor, areasToPlant, areasToRelease, CHECK_LOOK, checkJob, checkText, dayText, PART_PLANTED_COLOR, PLANTED_COLOR, plantedText, plantingAreas, plantsIn, plantsText, RELEASE_LOOK, stateText, yearColor, type AreaView, type PlantingArea } from '@/lib/planting-areas';
import { plannedSpecies } from '@/lib/planting-table';
import { PlantedForm, type PlantedKind } from './planted-form';
import { button, chip, Dot, FieldLayout, FieldRow, History, input, label, mainButton, MapOrTable, muted } from './field-parts';

const MARK_TEXT: Record<PlantMark['kind'], string> = { released: 'Released', part: 'Partly released', planted: 'Planted', partPlanted: 'Partly planted', unplanted: 'Not planted yet',
  good: 'Checked, all good', ...Object.fromEntries(Object.entries(CHECK_NEEDS).map(([kind, { label }]) => [kind, `Checked, needs: ${label.toLowerCase()}`])) as Record<CheckNeed, string> };
const STATES: ReleaseState[] = ['todo', 'planned', 'part', 'done', 'new'];
const CHECKS: CheckState[] = ['work', 'due', 'planned', 'good'];
const NEEDS = Object.keys(CHECK_NEEDS) as CheckNeed[];
const NO_PINS: never[] = [];

export type PlantingsViewProps = {
  view: AreaView; scope: string; myName: string; isManager: boolean; tasks: FarmTask[]; places: Place[]; height: number; today: string;
  onOpenJob: (id: string) => void;
  /** Between hand release and the checks, or the planting map and its table. */
  onView: (view: AreaView | 'table') => void;
  /** Without a job it makes a new one. */
  onSaveTask: (task: FarmTask | undefined, input: TaskInput) => Promise<unknown>;
};

const countsText = (counts: PlantCount[] = []) => counts.map(({ name, common, plants }) => `${common || name} ${plants.toLocaleString('en-NZ')}`).join(', ');

function Tick({ area, view, today, plan, onMark }: { area: PlantingArea; view: AreaView; today: string; plan: PlantingPlan | null; onMark: (kind: PlantMark['kind'], day: string, note: string, counts?: PlantCount[]) => void }) {
  const [day, setDay] = useState(today);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState<PlantedKind | null>(null);
  const mark = (kind: PlantMark['kind'], counts?: PlantCount[]) => { setAsking(false); setForm(null); onMark(kind, day || today, note.trim(), counts); setNote(''); };
  const fillIn = () => { setDay(plantedMark(area.marks)?.day ?? today); setForm('planted'); };
  const releasing = view === 'release';
  const checking = view === 'check';
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <label className={`${label} w-40 shrink-0`}>Day<input type="date" value={day} max={today} onChange={(event) => setDay(event.target.value)} className={input} /></label>
        <label className={`${label} min-w-0 flex-1`}>Note<input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} className={input} /></label>
      </div>
      {asking && <p role="alert" className="mt-2 text-sm font-semibold">Write in the note what it needs.</p>}
      {checking && (
        <>
          <button type="button" className={`mt-2 ${mainButton}`} onClick={() => mark('good')}>All good</button>
          <p className={`mt-2 ${label}`}>Or it needs</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {NEEDS.map((kind) => <button key={kind} type="button" className={button} onClick={() => (kind === 'needsOther' && !note.trim() ? setAsking(true) : mark(kind))}>{CHECK_NEEDS[kind].label}</button>)}
          </div>
        </>
      )}
      {form && <PlantedForm key={form} kind={form} planned={plannedSpecies(area, plan)} known={plan?.species ?? []} already={area.counts} onSave={(counts) => mark(form, counts)} onCancel={() => setForm(null)} />}
      {!checking && !form && <div className="mt-2 flex flex-wrap gap-2">
        {releasing && <button type="button" className={mainButton} onClick={() => mark('released')}>Released</button>}
        {releasing && <button type="button" className={button} onClick={() => mark('part')}>Partly released</button>}
        {!area.planted && <button type="button" className={mainButton} onClick={() => setForm('planted')}>Planted</button>}
        {!area.planted && <button type="button" className={button} onClick={() => setForm('partPlanted')}>Partly planted</button>}
        {view === 'planting' && area.planted && !area.counts.length && <button type="button" className={button} onClick={fillIn}>Fill in the numbers</button>}
        {view === 'planting' && area.partPlanted && <button type="button" className={button} onClick={() => mark('unplanted')}>Not planted yet</button>}
        {area.planted && <button type="button" className={button} onClick={() => mark('unplanted')}>Not planted yet</button>}
      </div>}
      {releasing && area.releaseJob && <p className={`mt-2 ${muted}`}>Released also finishes the job {area.releaseJob.task}. Put the hours on the job.</p>}
    </div>
  );
}

function Round({ from, today, onSave }: { from: string; today: string; onSave: (from: string) => Promise<boolean> }) {
  const [day, setDay] = useState(from);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-2 rounded-xl border border-[hsl(var(--border))] p-3">
      <label className={label}>Count from<input type="date" value={day} max={today} onChange={(event) => setDay(event.target.value)} className={input} /></label>
      <p className={`mt-1 ${muted}`}>Starting a new round? Pick today, and every area is to do again. Older releases stay in the record.</p>
      <button type="button" disabled={busy || !day} className={`mt-2 ${mainButton}`} onClick={async () => { setBusy(true); await onSave(day); setBusy(false); }}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  );
}

/** Hand release, the check twice a year, or planting: every area on the map in the colour of how it stands, with the list to tick off. */
export function PlantingsView({ view, scope, myName, isManager, tasks, places, height, today, onOpenJob, onView, onSaveTask }: PlantingsViewProps) {
  const { plantings, failed, mark, unmark, startRound, isWaiting } = usePlantings(scope, myName);
  const plan = usePlantingPlan(scope).data?.plan ?? null;
  const layers = useMapLayers().data?.layers;
  const [openId, setOpenId] = useState<string | null>(null);
  const [goTo, setGoTo] = useState<[number, number, number, number] | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const releasing = view === 'release';
  const checking = view === 'check';
  const round = checkRound(today);

  const all = useMemo(() => {
    const areas = plantingAreas({ features: (layers?.planting ?? []) as MapFeature[], places, marks: plantings.marks, jobs: tasks, from: plantings.releaseFrom, today });
    return view === 'planting' ? areasToPlant(areas, today) : areasToRelease(areas);
  }, [layers, places, plantings, tasks, today, view]);
  const kindOf = (area: PlantingArea) => (checking ? area.check.state : releasing ? area.state : area.planted ? 'planted' : area.partPlanted ? 'part' : String(area.year));
  const kinds = checking ? CHECKS.map((state) => ({ key: state as string, ...CHECK_LOOK[state] })) : releasing
    ? STATES.map((state) => ({ key: state as string, ...RELEASE_LOOK[state] }))
    : [...[...new Set(all.filter(({ planted, partPlanted }) => !planted && !partPlanted).map(({ year }) => year))].map((year) => ({ key: String(year), label: String(year), color: yearColor(year) })), { key: 'part', label: 'Partly planted', color: PART_PLANTED_COLOR }, { key: 'planted', label: 'Planted', color: PLANTED_COLOR }];
  const count = (key: string) => all.filter((area) => kindOf(area) === key).length;
  const areas = only && count(only) ? all.filter((area) => kindOf(area) === only) : all;
  const isDone = (area: PlantingArea) => (checking ? area.check.state !== 'due' : releasing ? area.state === 'done' : area.planted);
  const shapes = useMemo(() => areas.map((area) => ({
    id: area.id, name: `${area.name}${isDone(area) && !(checking && area.check.state !== 'good') ? ' ✓' : ''}`, color: areaColor(area, view), shapes: area.shapes,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isDone goes by the view
  })), [areas, view]);

  const finished = all.filter(isDone);
  // Just planted areas are not in this round.
  const inRound = releasing ? all.filter(({ state }) => state !== 'new') : all;
  const plants = (list: PlantingArea[]) => list.reduce((sum, area) => sum + area.plants, 0);
  /** What really went in counts, where it was filled in. */
  const plantsDone = view === 'planting' ? all.reduce((sum, area) => sum + (plantsIn(area) || (area.planted ? area.plants : 0)), 0) : plants(finished);

  const finish = (job: FarmTask, done: boolean) => {
    onSaveTask(job, { task: job.task, done }).catch(() => toast({ title: `The job ${job.task} was not changed. Open it to ${done ? 'finish it' : 'open it again'}.`, variant: 'destructive' }));
  };
  const tick = (area: PlantingArea) => (kind: PlantMark['kind'], day: string, note: string, counts?: PlantCount[]) => {
    const job = kind === 'released' ? area.releaseJob : undefined;
    const values: PlantMarkInput = { placeId: area.id, kind, day, note, taskId: job?.id ?? '', ...(counts && { counts }) };
    mark(values, `${MARK_TEXT[kind]}: ${area.name}`);
    if (job) finish(job, true);
  };
  const takeOff = async (item: PlantMark) => {
    if (!await unmark(item.id) || isCheckNeed(item.kind)) return;
    const job = tasks.find(({ id }) => id === item.taskId);
    if (job?.done) finish(job, false);
  };

  const makeJob = (area: PlantingArea) => {
    const job = checkJob(area);
    if (job) onSaveTask(undefined, job).then(() => onOpenJob(job.clientTaskId), () => toast({ title: 'The job was not made. Try again.', variant: 'destructive' }));
  };

  const details = (area: PlantingArea) => (
    <>
      <p className="text-sm">{[area.kinds.join(', '), plantsText(area.plants), `planting ${area.year}`].filter(Boolean).join(', ')}</p>
      {area.jobs.map((job) => (
        <div key={job.id} className="mt-1 flex items-center justify-between gap-2 text-sm">
          <span className="min-w-0">{job.task}</span>
          <button type="button" onClick={() => onOpenJob(job.id)} className="min-h-11 shrink-0 px-2 text-xs font-semibold underline">Open job</button>
        </div>
      ))}
      <Tick key={area.id} area={area} view={view} today={today} plan={plan} onMark={tick(area)} />
      {checking && area.check.state === 'work' && (
        <div className="mt-2 rounded-lg border border-[hsl(var(--border))] p-2 text-sm">
          <p className="font-semibold">{checkText(area)}</p>
          {area.check.mark?.note && <p>{area.check.mark.note}</p>}
          {isManager ? <button type="button" className={`mt-2 ${mainButton}`} onClick={() => makeJob(area)}>Make the job</button> : <p className={muted}>A manager makes the job.</p>}
        </div>
      )}
      <History lines={area.marks.map((item) => ({
        id: item.id, what: `${MARK_TEXT[item.kind]} ${dayText(item.day)}`, by: [item.byName, item.fromJob && 'from the job'].filter(Boolean).join(', '), note: [countsText(item.counts), item.note].filter(Boolean).join('. '), waiting: isWaiting(item.id),
        onRemove: !item.fromJob && (isManager || item.byId === scope) ? () => void takeOff(item) : undefined,
      }))} />
    </>
  );
  const open = all.find(({ id }) => id === openId);
  const years = [...new Set(areas.map(({ year }) => year))];
  const toggle = (area: PlantingArea) => {
    const next = area.id === openId ? null : area.id;
    setOpenId(next);
    if (next) setGoTo(geometryBounds(area.shapes.map(({ geometry }) => geometry)));
  };

  return (
    <FieldLayout height={height} map={(
      <FarmMap page fill pins={NO_PINS} ariaLabel={checking ? 'Map of the checks' : releasing ? 'Hand release map' : 'Planting map'}
        field={{ areas: shapes, openId, onTap: (id) => { setOpenId(id); setOnly(null); }, goTo, card: open && { title: open.name, content: details(open) } }} />
    )}>
      <div data-testid="field-summary" className="py-2 text-sm">
        {view !== 'planting' && (
          <div role="group" aria-label="Hand release or checks" className="mb-2 flex gap-1.5">
            {([['release', 'Hand release'], ['check', 'Checks']] as const).map(([key, name]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => { setOnly(null); onView(key); }} className={chip(view === key)}>{name}</button>)}
          </div>
        )}
        {view === 'planting' && <MapOrTable table={false} onView={onView} />}
        <p className="font-semibold">{checking ? 'Checked' : releasing ? 'Released' : 'Planted'}: {finished.length} of {inRound.length} {inRound.length === 1 ? 'area' : 'areas'}{plants(inRound) > 0 && `, ${plantsDone.toLocaleString('en-NZ')} of ${plantsText(plants(inRound))}`}</p>
        {releasing && <p className={muted}>Since {dayText(plantings.releaseFrom)}{isManager && <button type="button" aria-expanded={changing} onClick={() => setChanging(!changing)} className="ml-2 min-h-9 px-1 font-semibold underline">Change</button>}</p>}
        {checking && <p className={muted}>{round.name}, up to {dayText(round.until)}. Every area is checked twice a year.</p>}
        {releasing && changing && <Round key={plantings.releaseFrom} from={plantings.releaseFrom} today={today} onSave={async (from) => { const saved = await startRound(from); if (saved) setChanging(false); return saved; }} />}
        {failed && <p role="status" className="mt-1">Could not load what is done. Try again with signal.</p>}
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Show only">
          {kinds.filter(({ key }) => count(key)).map(({ key, label: name, color }) => (
            <button key={key} type="button" aria-pressed={only === key} onClick={() => setOnly(only === key ? null : key)} className={`${chip(only === key)} flex min-h-9 items-center gap-2 px-2.5 text-xs`}><Dot color={color} /><span>{name} {count(key)}</span></button>
          ))}
        </div>
      </div>
      {!all.length && <p className="text-sm">{view === 'planting' ? 'Nothing left to plant on the farm map.' : 'No planted areas on the farm map yet.'}</p>}
      {years.map((year) => (
        <section key={year} className="mb-3">
          <h2 className="py-1 text-sm font-semibold">Planting {year}</h2>
          <ul className="space-y-1.5">
            {areas.filter((area) => area.year === year).map((area) => (
              <FieldRow key={area.id} testId={`area-${area.id}`} open={area.id === openId} onToggle={() => toggle(area)} color={areaColor(area, view)} title={area.name}
                state={checking ? checkText(area) : releasing ? stateText(area) : plantedText(area)} side={plantsText(area.plants)}>{details(area)}</FieldRow>
            ))}
          </ul>
        </section>
      ))}
    </FieldLayout>
  );
}
