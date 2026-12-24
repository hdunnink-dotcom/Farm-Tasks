import { useState } from 'react';
import type { CrewNote, FarmTask } from '@workspace/api-client-react';
import { useCrewNotes } from '@/hooks/use-crew-notes';

export function noteWhen(createdAt: string): string {
  return new Date(createdAt).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function Note({ name, when, text }: { name: string; when: string; text: string }) {
  return (
    <li className="rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-sm">
      <p className="text-xs text-[hsl(var(--muted-foreground))]"><span className="font-semibold">{name}</span>, {when}</p>
      <p className="mt-1 whitespace-pre-wrap leading-6">{text}</p>
    </li>
  );
}

/** What people wrote on a job, under Harnold's own notes, with a box to add one. */
export function JobCrewNotes({ task, scope }: { task: FarmTask; scope: string | null }) {
  const { waiting, sent, add } = useCrewNotes(scope);
  const [text, setText] = useState('');
  const saved: CrewNote[] = task.crewNotes ?? [];
  const mine = [...sent.map((note) => ({ ...note, when: 'just now' })), ...waiting.map((note) => ({ ...note, when: 'waiting to send' }))]
    .filter((note) => note.taskId === task.id && !saved.some((item) => item.id === note.id));
  if (!scope && !saved.length) return null;
  return (
    <div data-testid="crew-notes">
      <p className="detail-label">Notes from the crew</p>
      {(saved.length > 0 || mine.length > 0) && (
        <ul className="mt-2 space-y-2">
          {saved.map((note) => <Note key={note.id} name={note.memberName} when={noteWhen(note.createdAt)} text={note.text} />)}
          {mine.map((note) => <Note key={note.id} name="You" when={note.when} text={note.text} />)}
        </ul>
      )}
      {scope && (
        <form className="mt-2 flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (text.trim()) { add(task.id, text.trim(), task.task); setText(''); } }}>
          <textarea aria-label="Add a note" placeholder="Add a note" rows={2} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} className="field-input min-h-11 flex-1 text-sm" />
          <button type="submit" disabled={!text.trim()} className="min-h-11 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold disabled:opacity-50">Add note</button>
        </form>
      )}
    </div>
  );
}
