import { useState } from 'react';
import type { FarmTask, HoursEntry, WorkTypes } from '@workspace/api-client-react';
import { dayState, taskDays } from '@workspace/planner-rules';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { findJobs } from '@/lib/day-check';
import { hoursText } from '@/lib/hours-week';
import { dayName, shiftDay, shortDay } from '@/lib/my-hours';
import { EntryRow, type EditHours } from './hours-view';
import { OtherHoursForm, type OtherHoursInput } from './other-hours-form';

const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold';
const outline = `${button} border border-[hsl(var(--border))]`;
const muted = 'text-[hsl(var(--muted-foreground))]';
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] disabled:opacity-50`;

const problemText = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

function JobLine({ task, day, onAdd }: { task: FarmTask; /** Shown to tell jobs with the same name apart. */ day?: string; onAdd: (task: FarmTask, hours: number) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const save = () => {
    const hours = Number(text);
    if (!text.trim() || !Number.isFinite(hours) || hours < 0.25 || hours > 16 || !Number.isInteger(hours * 4)) return setProblem('Hours must be 0.25 to 16 in quarter hours.');
    setSaving(true);
    onAdd(task, hours).catch((cause: unknown) => setProblem(problemText(cause, 'Could not save the hours.'))).finally(() => setSaving(false));
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <p className="min-w-0 flex-1 text-sm">{task.task}{day && <span className={`ml-2 text-xs ${muted}`}>{shortDay(day)}</span>}</p>
      <div className="flex items-center gap-2">
        <input
          type="number" inputMode="decimal" step={0.25} min={0.25} max={16} aria-label={`Hours on ${task.task}`} placeholder="h" value={text}
          onChange={(event) => { setText(event.target.value); setProblem(''); }}
          className="min-h-11 w-20 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-center text-base"
        />
        <button type="button" disabled={saving} aria-label={`Add hours on ${task.task}`} onClick={save} className={outline}>Add</button>
      </div>
      {problem && <p role="alert" className="w-full rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
    </li>
  );
}

/** The end of day check: the day's hours with the total, to change, add to and submit. A manager can do the same for someone else, but not submit it. */
export function MyDay({ person, date, today, earliest, entries, jobs, allJobs, submittedHours, workTypes, loading = false, onDate, onEdit, onAddJob, onAddOther, onSubmit }: {
  /** Whose day it is, when it is not my own. */
  person?: string;
  date: string;
  today: string;
  /** The first day that may be changed; blank for no limit. */
  earliest: string;
  /** My hours on this day. */
  entries: HoursEntry[];
  /** My jobs planned on this day without hours. */
  jobs: FarmTask[];
  /** Every job, to find one that was not planned. Only for someone else's day. */
  allJobs?: FarmTask[];
  /** The total when the day was submitted; null when it was not. */
  submittedHours: number | null;
  workTypes: WorkTypes;
  /** Nothing can be submitted until the hours have loaded. */
  loading?: boolean;
  onDate: (date: string) => void;
  onEdit: EditHours;
  onAddJob: (task: FarmTask, hours: number) => Promise<unknown>;
  onAddOther: (input: OtherHoursInput) => Promise<unknown>;
  onSubmit: (hours: number) => Promise<unknown>;
}) {
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const total = entries.reduce((sum, entry) => sum + entry.hours, 0);
  const state = dayState(total, submittedHours);
  const go = (days: number) => { setAdding(false); setSearch(''); setProblem(''); onDate(shiftDay(date, days)); };
  const submit = () => {
    setSending(true);
    setProblem('');
    onSubmit(total).catch((cause: unknown) => setProblem(problemText(cause, 'Could not submit your hours.'))).finally(() => setSending(false));
  };

  return (
    <section data-testid="my-day" className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous day" disabled={Boolean(earliest) && date <= earliest} onClick={() => go(-1)} className={`${outline} disabled:opacity-40`}><ChevronLeft size={16} /></button>
        <h2 className="text-center font-semibold">{person ? `${person}'s day` : 'My day'}{date === today ? ' today' : `, ${dayName(date)}`}</h2>
        <button type="button" aria-label="Next day" disabled={date >= today} onClick={() => go(1)} className={`${outline} disabled:opacity-40`}><ChevronRight size={16} /></button>
      </div>
      {loading ? <p className={`py-3 text-sm ${muted}`}>Loading the hours.</p> : (
        <>
          <ul className="mt-2 divide-y divide-[hsl(var(--border))]">
            {entries.map((entry) => <EntryRow key={`${entry.taskId}|${entry.hours}|${entry.activity}|${entry.note}`} entry={entry} editable onEdit={onEdit} workTypes={workTypes} />)}
          </ul>
          {!entries.length && <p className={`py-2 text-sm ${muted}`}>No hours yet.</p>}
          {jobs.length > 0 && (
            <div className="mt-2">
              <h3 className="detail-label">Planned, no hours yet</h3>
              <ul className="divide-y divide-[hsl(var(--border))]">{jobs.map((task) => <JobLine key={task.id} task={task} onAdd={onAddJob} />)}</ul>
            </div>
          )}
          {allJobs && (
            <div className="mt-2">
              <label className="block text-sm">Find another job
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Part of the name" className="mt-1 min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base" />
              </label>
              <ul className="divide-y divide-[hsl(var(--border))]">
                {findJobs(allJobs, search, date, entries).filter((task) => !jobs.includes(task)).map((task) => <JobLine key={task.id} task={task} day={taskDays(task).at(-1)} onAdd={(picked, hours) => onAddJob(picked, hours).then(() => setSearch(''))} />)}
              </ul>
            </div>
          )}
          <p data-testid="my-day-total" className="mt-3 flex justify-between border-t border-[hsl(var(--border))] pt-3 font-semibold"><span>Total</span><span>{hoursText(total)} h</span></p>
          {adding && <div className="mt-3"><OtherHoursForm key={date} today={today} day={date} earliest={earliest} workTypes={workTypes} onSave={async (input) => { await onAddOther(input); setAdding(false); }} /></div>}
          {problem && <p role="alert" className="mt-3 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
          {!person && state === 'changed' && <p className="mt-3 text-sm">You submitted {hoursText(submittedHours ?? 0)} h. Your hours have changed since.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {person ? <p className="min-h-11 content-center text-sm">{state === 'submitted' ? `${person} submitted this day.` : state === 'changed' ? `${person} submitted ${hoursText(submittedHours ?? 0)} h. The hours have changed since.` : `${person} has not submitted this day.`}</p>
              : state === 'submitted'
              ? <p role="status" className="min-h-11 content-center text-sm font-semibold text-[hsl(var(--primary))]">{total ? `Submitted, ${hoursText(total)} h.` : 'Submitted, no work this day.'}</p>
              : <button type="button" disabled={sending} onClick={submit} className={primary}>{state === 'changed' ? 'Submit again' : total ? 'Submit my hours' : "I didn't work this day"}</button>}
            <button type="button" onClick={() => setAdding((open) => !open)} className={outline}>{adding ? 'Close' : 'Add other hours'}</button>
          </div>
        </>
      )}
    </section>
  );
}
