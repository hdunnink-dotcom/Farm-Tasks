import { useEffect, useState } from 'react';
import { LEAVE_KINDS } from '@workspace/planner-rules';
import type { LeaveInput } from '@workspace/api-client-react';

const field = 'min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base';

export type LeaveStart = { memberId: string; date: string; kind: string };

/** Leave for one person, for a day or a period. It goes on their work days. */
export function LeaveForm({ people, start, onSave }: {
  people: Array<{ clerkId: string; displayName: string }>;
  /** Fills the form from a day in the month check. */
  start: LeaveStart | null;
  onSave: (input: LeaveInput) => Promise<unknown>;
}) {
  const [memberId, setMemberId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kind, setKind] = useState('annual');
  const [hours, setHours] = useState('8');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!start) return;
    setMemberId(start.memberId);
    setFrom(start.date);
    setTo(start.date);
    setKind(start.kind);
    setProblem('');
  }, [start]);

  const save = () => {
    const amount = Number(hours);
    if (!memberId) return setProblem('Pick a person.');
    if (!from || !to || from > to) return setProblem('Pick the first and last day.');
    if (!(amount > 0 && amount <= 16 && Number.isInteger(amount * 4))) return setProblem('Hours must be 0.25 to 16 in quarter hours.');
    setProblem('');
    setSaving(true);
    onSave({ memberId, from, to, kind, hours: amount }).then(
      () => { setFrom(''); setTo(''); },
      (cause: unknown) => setProblem(cause instanceof Error ? cause.message : 'Could not save the leave.'),
    ).finally(() => setSaving(false));
  };

  return (
    <div data-testid="leave-form" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm">Person
          <select value={memberId} onChange={(event) => setMemberId(event.target.value)} className={field}>
            <option value="">Pick one</option>
            {people.map((person) => <option key={person.clerkId} value={person.clerkId}>{person.displayName}</option>)}
          </select>
        </label>
        <label className="text-sm">Kind
          <select value={kind} onChange={(event) => setKind(event.target.value)} className={field}>
            {LEAVE_KINDS.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-sm">First day
          <input type="date" value={from} onChange={(event) => { setFrom(event.target.value); if (!to || to < event.target.value) setTo(event.target.value); }} className={field} />
        </label>
        <label className="text-sm">Last day
          <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className={field} />
        </label>
        <label className="text-sm">Hours a day
          <input type="number" step={0.25} min={0.25} max={16} value={hours} onChange={(event) => setHours(event.target.value)} className={field} />
        </label>
      </div>
      {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
      <button type="button" disabled={saving} onClick={save} className="min-h-11 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold disabled:opacity-50">Add leave</button>
    </div>
  );
}
