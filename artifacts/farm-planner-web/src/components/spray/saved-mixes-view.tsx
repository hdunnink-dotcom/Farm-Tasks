import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { Plus } from 'lucide-react';
import type { MixItem, SavedMix, SprayProduct, SprayRule } from '@workspace/api-client-react';
import { MixEditor } from './mix-editor';

type Draft = { id: string; name: string; notes: string; items: MixItem[]; isNew?: boolean };
type Note = { kind: 'ask'; openJobs: number } | { kind: 'done'; text: string };

const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
const button = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50';
const newId = () => `mix-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Harnold's saved mixes: edit, save, delete, start a job, and update the open jobs that use one. */
export function SavedMixesView({ mixes, products, rules, onSave, onDelete, onApply }: {
  mixes: SavedMix[];
  products: SprayProduct[];
  rules: SprayRule[];
  onSave: (id: string, input: { name: string; notes: string; items: MixItem[] }) => Promise<{ openJobs: number }>;
  onDelete: (id: string) => Promise<void>;
  onApply: (id: string) => Promise<{ updated: number }>;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => mixes.map((mix) => ({ ...mix })));
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [deleting, setDeleting] = useState('');
  // Keep unsaved new mixes when the list reloads.
  useEffect(() => setDrafts((current) => [...mixes.map((mix) => ({ ...mix })), ...current.filter((draft) => draft.isNew && !mixes.some((mix) => mix.id === draft.id))]), [mixes]);

  const edit = (id: string, change: Partial<Draft>) => { setProblem(null); setDrafts((current) => current.map((draft) => draft.id === id ? { ...draft, ...change } : draft)); };
  const fail = (id: string, cause: unknown, fallback: string) => setProblem({ id, text: cause instanceof Error ? cause.message : fallback });

  const save = async (draft: Draft) => {
    const name = draft.name.trim();
    const items = draft.items.filter((item) => item.name.trim());
    if (!name || !items.length) { setProblem({ id: draft.id, text: 'A mix needs a name and at least one product.' }); return; }
    setBusy(draft.id); setProblem(null);
    try {
      const { openJobs } = await onSave(draft.id, { name, notes: draft.notes.trim(), items });
      edit(draft.id, { isNew: false });
      setNotes((current) => ({ ...current, [draft.id]: openJobs > 0 ? { kind: 'ask', openJobs } : { kind: 'done', text: 'Mix saved.' } }));
    } catch (cause) { fail(draft.id, cause, 'Could not save the mix.'); } finally { setBusy(''); }
  };
  const apply = async (id: string) => {
    setBusy(id); setProblem(null);
    try {
      const { updated } = await onApply(id);
      setNotes((current) => ({ ...current, [id]: { kind: 'done', text: `${updated} ${updated === 1 ? 'job' : 'jobs'} updated.` } }));
    } catch (cause) { fail(id, cause, 'Could not update the jobs.'); } finally { setBusy(''); }
  };
  const remove = async (draft: Draft) => {
    setDeleting('');
    if (draft.isNew) { setDrafts((current) => current.filter((item) => item.id !== draft.id)); return; }
    setBusy(draft.id);
    try { await onDelete(draft.id); } catch (cause) { fail(draft.id, cause, 'Could not delete the mix.'); } finally { setBusy(''); }
  };
  const leave = (id: string) => setNotes((current) => { const next = { ...current }; delete next[id]; return next; });

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-serif text-xl font-semibold">Saved mixes</h2>
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Mixes to reuse on jobs. Change one here and you can update the open jobs that use it.</p>
      </div>
      <ul className="space-y-3">
        {drafts.map((draft) => {
          const label = draft.name.trim() || 'new mix';
          const note = notes[draft.id];
          return (
            <li key={draft.id} data-testid={`saved-mix-${draft.id}`} className="space-y-2 rounded-lg border border-[hsl(var(--border))] p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_2fr]">
                <input aria-label={`Name of mix ${label}`} value={draft.name} maxLength={80} placeholder="Mix name" onChange={(event) => edit(draft.id, { name: event.target.value })} className={field} />
                <input aria-label={`Notes for mix ${label}`} value={draft.notes} maxLength={300} placeholder="Notes, for example when to use it" onChange={(event) => edit(draft.id, { notes: event.target.value })} className={field} />
              </div>
              <MixEditor value={draft.items} onChange={(items) => edit(draft.id, { items })} products={products} notes="" rules={rules} />
              {problem?.id === draft.id && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem.text}</p>}
              {note && (
                <div data-testid="mix-jobs-note" className="flex flex-wrap items-center gap-2 rounded-lg bg-[hsl(var(--muted))] p-2 text-sm">
                  {note.kind === 'ask' ? (
                    <>
                      <span className="flex-1">{note.openJobs === 1 ? '1 open job uses this mix. Update it?' : `${note.openJobs} open jobs use this mix. Update them?`}</span>
                      <button type="button" className={primary} disabled={Boolean(busy)} onClick={() => void apply(draft.id)}>Update jobs</button>
                      <button type="button" className={button} onClick={() => leave(draft.id)}>Leave them</button>
                    </>
                  ) : note.text}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-label={`Save ${label}`} className={primary} disabled={Boolean(busy)} onClick={() => void save(draft)}>{busy === draft.id ? 'Saving' : 'Save'}</button>
                {deleting === draft.id
                  ? <button type="button" aria-label={`Yes, delete ${label}`} className={`${button} border-red-400 text-red-700`} onClick={() => void remove(draft)}>Yes, delete</button>
                  : <button type="button" aria-label={`Delete ${label}`} className={button} disabled={Boolean(busy)} onClick={() => setDeleting(draft.id)}>Delete</button>}
                {!draft.isNew && (
                  <Link href={`/tasks?${new URLSearchParams({ title: draft.name.trim(), mix: draft.id }).toString()}`} aria-label={`New job from ${label}`} className={button}>New job from this mix</Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className={button} onClick={() => setDrafts((current) => [...current, { id: newId(), name: '', notes: '', items: [], isNew: true }])}><Plus size={15} aria-hidden="true" />New mix</button>
    </section>
  );
}
