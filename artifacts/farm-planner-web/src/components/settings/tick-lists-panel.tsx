import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteTickList, getListTickListsQueryKey, listTickLists, saveTickList } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';

type Draft = { id: string; name: string; every: 'week' | 'month'; lines: string; memberIds: string[] };
const button = 'min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const outline = `${button} border border-[hsl(var(--border))]`;
const field = 'mt-1 min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base';
const muted = 'text-sm text-[hsl(var(--muted-foreground))]';

/** Harnold only: the lists the crew ticks off on Today every week or month. */
export function TickListsPanel({ people }: { people: Array<{ clerkId: string; displayName: string }> }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: [...getListTickListsQueryKey(), 'settings'], queryFn: () => listTickLists() });
  const lists = query.data?.lists ?? [];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const change = (values: Partial<Draft>) => setDraft((current) => current && { ...current, ...values });
  const lines = draft?.lines.split('\n').map((line) => line.trim()).filter(Boolean) ?? [];

  const work = async (action: () => Promise<unknown>, done: string, fallback: string) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: getListTickListsQueryKey() });
      setDraft(null);
      setRemoving('');
      setMessage(done);
    } catch (cause) {
      setMessage(serverMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };
  const whoFor = (memberIds: string[]) => memberIds.map((id) => people.find((person) => person.clerkId === id)?.displayName).filter(Boolean).join(', ') || (memberIds.length ? 'Nobody on the crew now' : 'Everyone');

  return (
    <section data-testid="panel-tick-lists" className="mb-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 md:p-7">
      <h2 className="font-serif text-xl font-semibold">Weekly and monthly lists</h2>
      <p className={`mt-1 ${muted}`}>The crew ticks these off on Today. One tick counts for everyone. Weekly lists start again on Monday, monthly lists on the 1st.</p>
      {query.isError && <p role="alert" className="mt-3 text-sm">Could not load the lists.</p>}
      <ul className="mt-3 divide-y divide-[hsl(var(--border))]">
        {lists.map((list) => (
          <li key={list.id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{list.name}</p>
              <p className={muted}>{list.every === 'week' ? 'Weekly' : 'Monthly'}, {list.lines.length} {list.lines.length === 1 ? 'line' : 'lines'}, {whoFor(list.memberIds)}</p>
            </div>
            {removing === list.id ? (
              <>
                <p className="w-full text-sm">Remove {list.name} and its ticks?</p>
                <button type="button" disabled={busy} className={outline} onClick={() => void work(() => deleteTickList(list.id), `${list.name} is removed.`, 'Could not remove the list.')}>Yes, remove</button>
                <button type="button" disabled={busy} className={outline} onClick={() => setRemoving('')}>Cancel</button>
              </>
            ) : (
              <>
                <button type="button" aria-label={`Change ${list.name}`} disabled={busy} className={outline} onClick={() => { setMessage(''); setDraft({ id: list.id, name: list.name, every: list.every, lines: list.lines.map((line) => line.text).join('\n'), memberIds: list.memberIds }); }}>Change</button>
                <button type="button" aria-label={`Remove ${list.name}`} disabled={busy} className={outline} onClick={() => setRemoving(list.id)}>Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
      {draft ? (
        <form className="mt-3 space-y-3 rounded-xl border border-[hsl(var(--border))] p-4" onSubmit={(event) => {
          event.preventDefault();
          void work(() => saveTickList(draft.id, { name: draft.name.trim(), every: draft.every, lines, memberIds: draft.memberIds }), `${draft.name.trim()} is saved.`, 'Could not save the list.');
        }}>
          <label className="block text-sm font-semibold">Name<input value={draft.name} maxLength={80} onChange={(event) => change({ name: event.target.value })} className={`${field} font-normal`} /></label>
          <label className="block text-sm font-semibold">How often
            <select value={draft.every} onChange={(event) => change({ every: event.target.value as Draft['every'] })} className={`${field} font-normal`}><option value="week">Every week</option><option value="month">Every month</option></select>
          </label>
          <label className="block text-sm font-semibold">What to check, one on each line<textarea value={draft.lines} rows={6} onChange={(event) => change({ lines: event.target.value })} className={`${field} py-2 font-normal`} /></label>
          <fieldset>
            <legend className="text-sm font-semibold">Who it is for</legend>
            <p className={muted}>Tick nobody and it is for everyone. You always see every list.</p>
            <div className="mt-1 flex flex-wrap gap-x-5">
              {people.map((person) => (
                <label key={person.clerkId} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={draft.memberIds.includes(person.clerkId)} className="size-5 accent-[hsl(var(--primary))]"
                    onChange={(event) => change({ memberIds: event.target.checked ? [...draft.memberIds, person.clerkId] : draft.memberIds.filter((id) => id !== person.clerkId) })} />
                  {person.displayName}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !draft.name.trim() || !lines.length} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>{busy ? 'Saving…' : 'Save list'}</button>
            <button type="button" disabled={busy} className={outline} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : <button type="button" className={`${outline} mt-3`} onClick={() => { setMessage(''); setDraft({ id: crypto.randomUUID(), name: '', every: 'week', lines: '', memberIds: [] }); }}>Add a list</button>}
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </section>
  );
}
