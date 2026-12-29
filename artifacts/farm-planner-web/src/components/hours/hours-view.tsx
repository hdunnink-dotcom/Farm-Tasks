import { useState } from 'react';
import type { ClockDay, HoursEntry, HoursEvent, JobTimeEntry, SubmittedDay, WorkTypes } from '@workspace/api-client-react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { canEditHours, dayName, historyLine, hoursText, teamWeek, weekDays, weekStart, type TeamPerson, type TeamRow } from '@/lib/hours-week';
import { hoursMarker, shortDay } from '@/lib/my-hours';
import { STANDARD_WORK_TYPES } from '@/hooks/use-work-types';
import { withCurrent } from '@/lib/work-draft';
import { dayKey, submittedStates } from '@/lib/day-check';
import type { DayState } from '@workspace/planner-rules';
import { ClockMark, ClockNote, clockFlag } from './clock-note';

/** What a Change saves. A category is only for hours not on a job; job hours follow the job. */
export type HoursChange = { hours: number; activity: string; note: string; category?: string };
export type EditHours = (entry: HoursEntry, change: HoursChange) => Promise<unknown>;

const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold';
const muted = 'text-[hsl(var(--muted-foreground))]';
const select = 'min-h-11 max-w-56 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 text-base';

/** A tick on a submitted day, or a note that it changed after that. */
export function SubmittedMark({ state }: { state: DayState | undefined }) {
  if (state === 'submitted') return <span role="img" aria-label="Submitted" title="Submitted" className="ml-1 text-xs text-[hsl(var(--primary))]">✓</span>;
  if (state === 'changed') return <span role="img" aria-label="Changed after submitting" title="Changed after submitting" className="ml-1 text-xs text-[hsl(5_61%_42%)]">✎</span>;
  return null;
}

export type PickDay = (memberId: string, date: string) => void;

/** One person's hours on one day in the team table. A tap opens that day, to add or change hours. */
export function DayCell({ row, day, today, state, clocks = [], onPickDay }: { row: TeamRow; day: string; today: string; state: DayState | undefined; clocks?: ClockDay[]; onPickDay?: PickDay }) {
  const hours = row.perDay[day];
  return (
    <>
      {onPickDay && day <= today ? (
        <button
          type="button"
          aria-label={`${row.memberName}, ${dayName(day)}: ${hours ? `${hoursText(hours)} h` : 'no hours'}`}
          onClick={() => onPickDay(row.memberId, day)}
          className="min-h-11 min-w-8 rounded-lg hover:bg-[hsl(var(--muted))]"
        >
          {hours ? hoursText(hours) : <span aria-hidden="true" className="opacity-40">+</span>}
        </button>
      ) : hours ? hoursText(hours) : ''}
      {row.lateDays.has(day) && <span aria-label="Added or changed later" title="Added or changed later" className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[hsl(var(--accent))] align-super" />}
      <SubmittedMark state={state} />
      <ClockMark flag={clockFlag(clocks.find((one) => one.memberId === row.memberId && one.date === day), hours ?? 0, today)} />
    </>
  );
}

export function EntryRow({ entry, editable, onEdit, workTypes = STANDARD_WORK_TYPES }: { entry: HoursEntry; editable: boolean; onEdit: EditHours; workTypes?: WorkTypes }) {
  const other = entry.taskId.startsWith('other-');
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(hoursText(entry.hours));
  const [category, setCategory] = useState(entry.category);
  const [activity, setActivity] = useState(entry.activity);
  const [note, setNote] = useState(entry.note);
  const [problem, setProblem] = useState('');
  const marker = hoursMarker(entry);
  const save = () => {
    const hours = Number(text);
    if (!text.trim() || !Number.isFinite(hours) || hours < 0 || hours > 16 || !Number.isInteger(hours * 4)) {
      setProblem('Hours must be 0 to 16 in quarter hours. Put 0 to remove them.');
      return;
    }
    onEdit(entry, { hours, activity, note: note.trim(), ...(other ? { category } : {}) }).then(() => setEditing(false), (cause: unknown) => setProblem(cause instanceof Error ? cause.message : 'Could not save the hours.'));
  };
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm">{entry.taskTitle}</p>
          {entry.activity && <p className={`text-xs ${muted}`}>{entry.activity}</p>}
          {entry.note && <p className="whitespace-pre-line text-xs italic">{entry.note}</p>}
          {marker && <p className={`text-xs italic ${muted}`}>{marker}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-sm font-semibold">{hoursText(entry.hours)} h</span>
          {editable && !editing && (
            <button type="button" aria-label={`Change ${entry.taskTitle}, ${dayName(entry.date)}`} onClick={() => setEditing(true)} className={`${button} border border-[hsl(var(--border))]`}>Change</button>
          )}
        </div>
      </div>
      {editing && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`hours-${entry.memberId}-${entry.taskId}-${entry.date}`} className="text-sm">Hours</label>
          <input
            id={`hours-${entry.memberId}-${entry.taskId}-${entry.date}`}
            type="number" inputMode="decimal" step={0.25} min={0} max={16}
            value={text}
            onChange={(event) => { setText(event.target.value); setProblem(''); }}
            className="min-h-11 w-20 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-center text-base"
          />
          {other && (
            <label className="text-sm">Main category{' '}
              <select value={category} onChange={(event) => { setCategory(event.target.value); setActivity(''); }} className={select}>
                {withCurrent(workTypes.categories, category).map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          )}
          <label className="text-sm">Type of work{' '}
            <select value={activity} onChange={(event) => setActivity(event.target.value)} className={select}>
              <option value="">Not set</option>
              {withCurrent(workTypes.workTypes[category] ?? [], activity).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label htmlFor={`note-${entry.memberId}-${entry.taskId}-${entry.date}`} className="w-full text-sm">Note</label>
          <textarea
            id={`note-${entry.memberId}-${entry.taskId}-${entry.date}`}
            maxLength={1000} rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base"
          />
          <button type="button" onClick={save} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>Save</button>
          <button type="button" onClick={() => { setEditing(false); setText(hoursText(entry.hours)); setCategory(entry.category); setActivity(entry.activity); setNote(entry.note); setProblem(''); }} className={`${button} border border-[hsl(var(--border))]`}>Cancel</button>
          {problem && <p role="alert" className="w-full rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
        </div>
      )}
    </li>
  );
}

export function PersonDays({ entries, days, editable, onEdit, workTypes, totalLabel = 'Week total', emptyText = 'No hours this week.', clocks = [], jobTimes = [] }: {
  /** One person's. */
  clocks?: ClockDay[]; jobTimes?: JobTimeEntry[];
  entries: HoursEntry[]; days: string[]; editable: (entry: HoursEntry) => boolean; onEdit: EditHours; workTypes?: WorkTypes; totalLabel?: string; emptyText?: string;
}) {
  const worked = days.filter((day) => entries.some((entry) => entry.date === day) || clocks.some((clock) => clock.date === day));
  const total = entries.reduce((sum, entry) => sum + entry.hours, 0);
  return (
    <div data-testid="hours-days">
      <p data-testid="hours-week-total" className="mb-2 text-sm font-semibold">{totalLabel}: {hoursText(total)} h</p>
      {!worked.length && <p className={`text-sm ${muted}`}>{emptyText}</p>}
      <div className="space-y-3">
        {worked.map((day) => {
          const onDay = entries.filter((entry) => entry.date === day);
          const dayHours = onDay.reduce((sum, entry) => sum + entry.hours, 0);
          return (
            <section key={day} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2">
              <h3 className="flex justify-between text-sm font-semibold">
                <span>{dayName(day)}</span>
                <span>{hoursText(dayHours)} h</span>
              </h3>
              <ClockNote clock={clocks.find((clock) => clock.date === day)} jobHours={dayHours} jobTimes={jobTimes.filter((time) => time.date === day)} />
              <ul className="divide-y divide-[hsl(var(--border))]">
                {onDay.map((entry) => <EntryRow key={`${entry.memberId}|${entry.taskId}|${entry.date}|${entry.hours}|${entry.activity}|${entry.note}`} entry={entry} editable={editable(entry)} onEdit={onEdit} workTypes={workTypes} />)}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The hours week, Monday first. Harnold sees the team; crew see their own. */
export function HoursView({ isHarnold, meId, today, monday, entries, history, onWeek, onEdit, workTypes, submitted = [], people, onPickDay, clocks = [], jobTimes = [] }: {
  isHarnold: boolean;
  meId: string;
  today: string;
  monday: string;
  entries: HoursEntry[];
  history: HoursEvent[];
  onWeek: (by: -1 | 1) => void;
  onEdit: EditHours;
  workTypes?: WorkTypes;
  submitted?: SubmittedDay[];
  /** The team, so people without hours have a row too. */
  people?: TeamPerson[];
  onPickDay?: PickDay;
  clocks?: ClockDay[];
  jobTimes?: JobTimeEntry[];
}) {
  const states = submittedStates(entries, submitted);
  const [person, setPerson] = useState<string | null>(null);
  const days = weekDays(monday);
  const rows = teamWeek(entries, days, people);
  const shown = isHarnold ? (person ? entries.filter((entry) => entry.memberId === person) : []) : entries.filter((entry) => entry.memberId === meId);
  const editable = (entry: HoursEntry) => canEditHours(entry, { meId, isHarnold, today });
  const lines = history.filter((event) => isHarnold || event.memberId === meId).sort((a, b) => b.at.localeCompare(a.at));
  const whose = isHarnold ? person : meId;
  const personName = rows.find((row) => row.memberId === person)?.memberName;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous week" onClick={() => onWeek(-1)} className={`${button} border border-[hsl(var(--border))]`}><ChevronLeft size={16} /></button>
        <p className="text-sm font-semibold">{dayName(days[0])} to {dayName(days[6])}</p>
        <button type="button" aria-label="Next week" disabled={monday >= weekStart(today)} onClick={() => onWeek(1)} className={`${button} border border-[hsl(var(--border))] disabled:opacity-40`}><ChevronRight size={16} /></button>
      </div>

      {isHarnold && (
        <div className="overflow-x-auto rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          <table className="w-full text-sm">
            <thead>
              <tr className={`text-xs ${muted}`}>
                <th className="px-2 py-2 text-left font-medium">Person</th>
                {days.map((day) => <th key={day} className="px-1 py-2 text-center font-medium">{shortDay(day)}</th>)}
                <th className="px-2 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={9} className={`px-2 py-3 ${muted}`}>No hours this week.</td></tr>}
              {rows.map((row) => (
                <tr key={row.memberId} data-testid={`hours-row-${row.memberId}`} className={`border-t border-[hsl(var(--border))] ${row.memberId === person ? 'bg-[hsl(var(--muted))]' : ''}`}>
                  <td className="px-2 py-1">
                    <button type="button" onClick={() => setPerson(row.memberId === person ? null : row.memberId)} className="min-h-11 text-left font-semibold underline-offset-2 hover:underline">{row.memberName}</button>
                  </td>
                  {days.map((day) => (
                    <td key={day} data-testid={`hours-cell-${day}`} className="whitespace-nowrap px-1 py-1 text-center">
                      <DayCell row={row} day={day} today={today} state={states.get(dayKey(row.memberId, day))} clocks={clocks} onPickDay={onPickDay} />
                    </td>
                  ))}
                  <td data-testid="hours-total" className="px-2 py-1 text-right font-semibold">{hoursText(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {isHarnold && !person && rows.length > 0 && <p className={`text-xs ${muted}`}>Tap a name to see their days{onPickDay ? ', or a day to add or change hours' : ''}. A tick marks a submitted day, a dot hours added or changed later, a clock that the clock and the job hours differ.</p>}

      {(!isHarnold || person) && (
        <section>
          {personName && <h2 className="detail-label mb-2">{personName}</h2>}
          <PersonDays entries={shown} days={days} editable={editable} onEdit={onEdit} workTypes={workTypes} clocks={clocks.filter((clock) => clock.memberId === whose)} jobTimes={jobTimes.filter((time) => time.memberId === whose)} />
        </section>
      )}

      <section>
        <h2 className="detail-label mb-2">Changes this week</h2>
        {!lines.length ? <p className={`text-sm ${muted}`}>No changes this week.</p> : (
          <ul data-testid="hours-history" className="space-y-1 text-sm">
            {lines.map((event) => <li key={event.id}>{historyLine(event)}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
