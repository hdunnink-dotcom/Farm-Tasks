import { useState } from 'react';
import type { ClockInput, WorkTypes } from '@workspace/api-client-react';
import { clockProblem, quarterHours, workedMinutes, type ClockTimes, type JobTime } from '@workspace/planner-rules';
import { Minus, Plus } from 'lucide-react';
import { Sheet } from '@/components/plan/finish-sheets';
import { fillRows, workKey, type DayRow } from '@/lib/clock-day';
import { hoursText } from '@/lib/hours-week';
import { TimesFields } from './times-fields';

type Other = { category: string; activity: string; hours: number; note?: string };
/** Small jobs in between, named with one tap. */
const SMALL_JOBS = [
  { name: 'Cleaning tools', category: 'Property & Grounds', activity: 'Machinery and vehicle upkeep' },
  { name: 'Tidying up', category: 'Property & Grounds', activity: 'Yard and storage tidy' },
];
const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold';
const outline = `${button} border border-[hsl(var(--border))]`;
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] disabled:opacity-50`;
const field = 'mt-1 min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base';
const validLine = (hours: number) => Number.isFinite(hours) && hours >= 0 && hours <= 16 && Number.isInteger(hours * 4);

function HoursLine({ title, label, value, onChange, onRemove, note, onNote }: { title: string; label: string; value: number; onChange: (hours: number) => void; onRemove?: () => void; note?: string; onNote?: (note: string) => void }) {
  /** What is being typed, such as "2." on the way to 2.5. */
  const [typed, setTyped] = useState<string | null>(null);
  const step = (by: number) => { setTyped(null); onChange(Math.min(16, Math.max(0, Math.round((value + by) * 4) / 4))); };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <p className={`min-w-0 flex-1 text-sm ${value ? '' : 'text-[hsl(var(--muted-foreground))]'}`}>{title}{onRemove && <button type="button" onClick={onRemove} className="ml-2 min-h-8 text-xs underline">Take off</button>}</p>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Less on ${label}`} onClick={() => step(-0.25)} className={`${button} bg-[hsl(var(--muted))]`}><Minus size={16} /></button>
        <input type="number" inputMode="decimal" step={0.25} min={0} max={16} aria-label={`Hours on ${label}`} value={typed ?? String(value)}
          onFocus={(event) => event.target.select()} onBlur={() => setTyped(null)}
          onChange={(event) => { setTyped(event.target.value); onChange(Number(event.target.value)); }}
          className="min-h-11 w-16 rounded-lg border border-[hsl(var(--border))] bg-transparent text-center text-base" />
        <button type="button" aria-label={`More on ${label}`} onClick={() => step(0.25)} className={`${button} bg-[hsl(var(--muted))]`}><Plus size={16} /></button>
      </div>
      {onNote && <input type="text" aria-label="What did you do? (optional)" placeholder="What did you do? (optional)" maxLength={1000} value={note ?? ''} onChange={(event) => onNote(event.target.value)} className={`${field} mt-0`} />}
    </li>
  );
}

function OtherWork({ workTypes, onAdd, onCancel }: { workTypes: WorkTypes; onAdd: (category: string, activity: string) => void; onCancel: () => void }) {
  const [category, setCategory] = useState('');
  const [activity, setActivity] = useState('');
  const types = workTypes.workTypes[category] ?? [];
  return (
    <div className="mt-2 rounded-xl border border-[hsl(var(--border))] p-3">
      <label className="block text-sm">Main category
        <select value={category} onChange={(event) => { setCategory(event.target.value); setActivity(''); }} className={field}>
          <option value="">Pick one</option>
          {workTypes.categories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="mt-2 block text-sm">Type of work
        <select value={activity} disabled={!types.length} onChange={(event) => setActivity(event.target.value)} className={field}>
          <option value="">{category ? 'Pick one' : 'Pick a main category first'}</option>
          {types.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={!category || (types.length > 0 && !activity)} onClick={() => onAdd(category, activity)} className={primary}>Add it</button>
        <button type="button" onClick={onCancel} className={outline}>Cancel</button>
      </div>
    </div>
  );
}

/** Clocking out: the times, and the day's hours already shared out over the jobs, to put right and submit in one tap. */
export function FinishDaySheet({ date, title, start, rows, waitingOther, times, workTypes, onClock, onSave, onClose }: {
  date: string;
  title: string;
  /** The day to start from. */
  start: ClockTimes;
  rows: DayRow[];
  /** Other work saved on this phone that the server does not have yet. */
  waitingOther: Other[];
  times: JobTime[];
  workTypes: WorkTypes;
  /** The day is on the clock, so it can be taken off. */
  onClock: boolean;
  onSave: (input: ClockInput) => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState(start);
  const [changed, setChanged] = useState<Record<string, number>>({});
  const [other, setOther] = useState(waitingOther);
  const [adding, setAdding] = useState(false);
  /** Open time goes on the jobs. */
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState('');

  const otherHours = other.reduce((sum, line) => sum + line.hours, 0);
  const hours = fillRows(rows, changed, otherHours, day, times, all);
  const total = rows.reduce((sum, row) => sum + hours[row.id]!, 0) + otherHours;
  const worked = clockProblem(day) ? null : quarterHours(workedMinutes(day) ?? 0);
  const gap = worked === null ? 0 : Math.round((worked - total) * 100) / 100;
  const clear = () => setProblem('');

  const save = () => {
    const wrong = clockProblem(day) ?? ([...rows.map((row) => hours[row.id]!), ...other.map((line) => line.hours)].every(validLine) ? null : 'Hours must be in quarter hours, up to 16.');
    if (wrong) { setProblem(wrong); return; }
    onSave({
      date, start: day.start, finish: day.finish ?? '', breakMinutes: day.breakMinutes,
      jobs: rows.filter((row) => hours[row.id]! > 0 || row.saved).map((row) => ({ taskId: row.id, hours: hours[row.id]! })),
      other: other.filter((line) => line.hours > 0).map((line) => ({ ...line, note: (line.note ?? '').trim() })), submitHours: total,
    });
  };
  const addOther = (category: string, activity: string, extra = gap > 0 ? gap : 0.5, note = '') => {
    setAdding(false);
    clear();
    const saved = rows.find((row) => row.work === workKey(category, activity));
    if (saved) setChanged({ ...changed, [saved.id]: hours[saved.id]! + extra });
    else if (other.some((line) => line.category === category && line.activity === activity)) setOther(other.map((line) => (line.category === category && line.activity === activity ? { ...line, hours: line.hours + extra } : line)));
    else setOther([...other, { category, activity, hours: extra, note }]);
  };

  const small = SMALL_JOBS.filter((one) => workTypes.workTypes[one.category]?.includes(one.activity));
  const openTimed = rows.some((row) => changed[row.id] === undefined && row.saved === null && hours[row.id]! > 0);

  return (
    <Sheet label={title} eyebrow="Clock out" title={title} onClose={onClose}>
      <TimesFields day={day} onChange={(next) => { setDay(next); clear(); }} />
      {worked !== null && <p className="mt-3 text-sm">You worked <strong>{hoursText(worked)} h</strong>. Is this right?</p>}
      <ul className="mt-1 divide-y divide-[hsl(var(--border))]">
        {rows.map((row) => <HoursLine key={row.id} title={row.title} label={row.title} value={hours[row.id]!} onChange={(value) => { setChanged({ ...changed, [row.id]: value }); clear(); }} />)}
        {other.map((line, index) => {
          const name = [line.category, line.activity].filter(Boolean).join(', ');
          return <HoursLine key={name} title={name} label={name} value={line.hours} note={line.note} onNote={(note) => setOther(other.map((one, at) => (at === index ? { ...one, note } : one)))} onRemove={() => setOther(other.filter((_, at) => at !== index))} onChange={(value) => { setOther(other.map((one, at) => (at === index ? { ...one, hours: value } : one))); clear(); }} />;
        })}
      </ul>
      {gap !== 0 && worked !== null && (
        <p data-testid="clock-gap" className="mt-3 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{gap > 0 ? `${hoursText(gap)} h is not on a job yet.` : `${hoursText(-gap)} h more on jobs than on the clock.`} {gap > 0 ? 'What was it?' : 'You can still save.'}</p>
      )}
      {adding ? <OtherWork workTypes={workTypes} onAdd={(category, activity) => addOther(category, activity)} onCancel={() => setAdding(false)} /> : (
        <div className="mt-3">
          {gap <= 0 && <p className="mb-1 text-sm">Small jobs in between?</p>}
          <div className="flex flex-wrap gap-2">
            {small.map((one) => <button key={one.name} type="button" onClick={() => addOther(one.category, one.activity, gap > 0 && gap <= 1 ? gap : 0.5, one.name)} className={outline}>{one.name}</button>)}
            <button type="button" onClick={() => setAdding(true)} className={outline}>Something else</button>
            {gap > 0 && openTimed && <button type="button" onClick={() => { setAll(true); clear(); }} className={outline}>Put it on my jobs</button>}
          </div>
        </div>
      )}
      {problem && <p role="alert" className="mt-3 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
      <button type="button" onClick={save} className={`${primary} mt-3 min-h-12 w-full text-base`}>Save and submit</button>
      {onClock && <button type="button" onClick={() => onSave({ date, start: '', finish: '', breakMinutes: 0 })} className="mt-2 min-h-11 w-full text-sm underline">Take this day off the clock</button>}
    </Sheet>
  );
}
