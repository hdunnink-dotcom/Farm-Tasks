import { useState } from 'react';
import { prepareFarmEvent } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { serverMessage } from '@/hooks/use-plan-actions';

/** Type in a visit or event, and get the jobs to do beforehand to approve. */
export function EventPrepForm({ onReady }: { onReady: (message: string) => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !date) { setProblem('Give the event a name and a day.'); return; }
    setBusy(true);
    setProblem('');
    try {
      const { jobs } = await prepareFarmEvent({ title: title.trim(), date, notes: notes.trim() });
      onReady(jobs ? `${jobs} job${jobs === 1 ? '' : 's'} to check for ${title.trim()}.` : `Nothing to prepare for ${title.trim()}.`);
      setTitle('');
      setDate('');
      setNotes('');
    } catch (error) {
      setProblem(serverMessage(error, 'Could not write the list. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const field = 'field-input mt-2 w-full';
  return (
    <form onSubmit={(event) => void submit(event)} data-testid="event-prep-form" className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
      <h2 className="font-serif text-2xl">Get ready for a visit or event</h2>
      <p className="mt-1 text-xs leading-5 text-[hsl(var(--muted-foreground))]">Suggests the jobs to do beforehand, from your playbook and the work you do regularly. You approve each one.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_11rem]">
        <label className="text-xs font-semibold">What is on?<input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Owner arrives, stays two weeks" className={field} /></label>
        <label className="text-xs font-semibold">First day<input type="date" value={date} min={aucklandDate(new Date())} onChange={(event) => setDate(event.target.value)} className={field} /></label>
      </div>
      <label className="mt-3 block text-xs font-semibold">Anything to know (optional)<textarea value={notes} rows={2} maxLength={2000} onChange={(event) => setNotes(event.target.value)} className={`${field} resize-y`} /></label>
      {problem && <p role="alert" className="mt-3 text-sm text-[hsl(var(--destructive))]">{problem}</p>}
      <button type="submit" disabled={busy} className="mt-4 min-h-11 rounded-xl bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{busy ? 'Writing the list…' : 'Suggest the jobs'}</button>
    </form>
  );
}
