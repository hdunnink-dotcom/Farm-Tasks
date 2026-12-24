import { useState } from 'react';
import type { WorkTypes } from '@workspace/api-client-react';

const field = 'min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base';

export type OtherHoursInput = { date: string; hours: number; category: string; activity: string; note: string };

/** Hours that are not on a job: a main category, the type of work and a note. */
export function OtherHoursForm({ today, day, earliest, workTypes, onSave }: {
  today: string;
  /** Saves on this day, without asking for one. */
  day?: string;
  /** The first day that may be picked; blank for no limit. */
  earliest: string;
  workTypes: WorkTypes;
  onSave: (input: OtherHoursInput) => Promise<unknown>;
}) {
  const [date, setDate] = useState(day ?? today);
  const [category, setCategory] = useState('');
  const [activity, setActivity] = useState('');
  const [hours, setHours] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = () => {
    const amount = Number(hours);
    if (!category) return setProblem('Pick a main category.');
    if (!activity && workTypes.workTypes[category]?.length) return setProblem('Pick the type of work.');
    if (!hours.trim() || !Number.isFinite(amount) || amount < 0.25 || amount > 16 || !Number.isInteger(amount * 4)) {
      return setProblem('Hours must be 0.25 to 16 in quarter hours.');
    }
    if (!date || date > today || (earliest && date < earliest)) return setProblem('Pick today or a day in the last 14 days.');
    setSaving(true);
    onSave({ date, hours: amount, category, activity: activity.trim(), note: note.trim() }).then(
      () => { setActivity(''); setHours(''); setNote(''); setProblem(''); },
      (cause: unknown) => setProblem(cause instanceof Error ? cause.message : 'Could not save the hours.'),
    ).finally(() => setSaving(false));
  };

  const clear = () => setProblem('');
  return (
    <div data-testid="other-hours-form" className="grid gap-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3 sm:grid-cols-2">
      {!day && (
        <label className="text-sm">Day
          <input type="date" value={date} min={earliest || undefined} max={today} onChange={(event) => { setDate(event.target.value); clear(); }} className={field} />
        </label>
      )}
      <label className="text-sm">Main category
        <select value={category} onChange={(event) => { setCategory(event.target.value); setActivity(''); clear(); }} className={field}>
          <option value="">Pick one</option>
          {workTypes.categories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-sm">Type of work
        <select value={activity} disabled={!category} onChange={(event) => { setActivity(event.target.value); clear(); }} className={field}>
          <option value="">{category ? 'Pick one' : 'Pick a main category first'}</option>
          {(workTypes.workTypes[category] ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-sm">Hours
        <input type="number" inputMode="decimal" step={0.25} min={0.25} max={16} value={hours} onChange={(event) => { setHours(event.target.value); clear(); }} className={field} />
      </label>
      <label className="text-sm sm:col-span-2">Note
        <textarea maxLength={1000} rows={3} value={note} onChange={(event) => setNote(event.target.value)} className={`${field} py-2`} />
      </label>
      {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm sm:col-span-2">{problem}</p>}
      <div className="sm:col-span-2">
        <button type="button" disabled={saving} onClick={save} className="min-h-11 rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">Add hours</button>
      </div>
    </div>
  );
}
