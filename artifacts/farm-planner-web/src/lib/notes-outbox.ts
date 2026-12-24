import { flushOutbox, readOutbox, readRefused, setRefused, writeOutbox, type Queued } from './outbox';

/** A crew note waiting on the phone for signal. Every note is kept; none replaces another. */
export type NoteEntry = { id: string; taskId: string; text: string; /** The job's name, to show when the server refuses the note. */ title?: string };

const key = (scope: string) => `farm-notes-outbox:${scope}`;
const same = (a: NoteEntry, b: NoteEntry) => a.id === b.id;

export function pendingNotes(scope: string): Array<Queued<NoteEntry>> {
  return readOutbox<NoteEntry>(key(scope));
}

export function queueNote(scope: string, entry: NoteEntry, now = Date.now()): void {
  writeOutbox<NoteEntry>(key(scope), [...pendingNotes(scope), { ...entry, queuedAt: now }]);
}

export function flushNotes(scope: string, send: (entry: NoteEntry & { writtenAt: string }) => Promise<unknown>, now = Date.now()) {
  return flushOutbox<NoteEntry>(key(scope), same, ({ id, taskId, text, queuedAt }) => send({ id, taskId, text, writtenAt: new Date(queuedAt).toISOString() }), now, 'The note was not saved.');
}

export const refusedNotes = (scope: string) => readRefused<NoteEntry>(key(scope));
/** Without a message the note goes off the list. */
export const setRefusedNotes = (scope: string, entry: Queued<NoteEntry>, message?: string) => setRefused<NoteEntry>(key(scope), same, entry, message);
