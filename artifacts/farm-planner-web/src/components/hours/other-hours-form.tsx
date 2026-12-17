import { useState } from 'react';
import { HOURS_ACTIVITIES } from '@/lib/hours-activities';

const field = 'min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base';

export type OtherHoursInput = { date: string; hours: number; category: string; activity: string; note: string };

/** Hours that are not on a job: a work type, what was done and a note. */
export function OtherHoursForm({ today, earliest, workTypes, onSave }: {
  today: string;
  /** The first day that may be picked; blank for no limit. */
  earliest: string;
  workTypes: string[];
  onSave: (input: OtherHoursInput) => Promise<unknown>;
}) {
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState('');
  const [activity, setActivity] = useState('');
  const [hours, setHours] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = () => {
    const amount = Number(hours);
    if (!category) return setProblem('Pick a work type.');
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
      <label className="text-sm">Day
        <input type="date" value={date} min={earliest || undefined} max={today} onChange={(event) => { setDate(event.target.value); clear(); }} className={field} />
      </label>
      <label className="text-sm">Work type
        <select value={category} onChange={(event) => { setCategory(event.target.value); clear(); }} className={field}>
          <option value="">Pick one</option>
          {workTypes.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-sm">Activity
        <input list="other-hours-activities" maxLength={60} value={activity} onChange={(event) => setActivity(event.target.value)} className={field} />
        <datalist id="other-hours-activities">{HOURS_ACTIVITIES.map((name) => <option key={name} value={name} />)}</datalist>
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
