import { useCallback, useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { addCrewNote } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { flushNotes, pendingNotes, queueNote, type NoteEntry } from '@/lib/notes-outbox';

const RETRY_MS = 60_000;
/** Notes sent from this screen, shown until the job itself is loaded again with them. */
const sent: NoteEntry[] = [];
const running = new Map<string, Promise<boolean>>();

/** Sends the notes waiting on this phone, one run at a time. True when any went. */
function sendWaiting(scope: string): Promise<boolean> {
  const busy = running.get(scope);
  if (busy) return busy.then(() => (pendingNotes(scope).length ? sendWaiting(scope) : true));
  const run = flushNotes(scope, async ({ taskId, ...note }) => {
    try {
      await addCrewNote(taskId, note);
      sent.push({ taskId, id: note.id, text: note.text });
    } catch (cause) {
      throw Object.assign(new Error(serverMessage(cause, 'The note was not saved.')), { status: (cause as { status?: number } | null)?.status });
    }
  }).then(({ sent: count, dropped }) => {
    dropped.forEach(({ message }) => toast({ title: `Note not saved: ${message}`, variant: 'destructive' }));
    return count > 0;
  }).finally(() => running.delete(scope));
  running.set(scope, run);
  return run;
}

/** Leaves notes on jobs, and keeps trying the ones that waited for signal. */
export function useCrewNotes(scope: string | null) {
  const queryClient = useContext(QueryClientContext);
  const [, redraw] = useState(0);

  const send = useCallback(async () => {
    if (!scope || !pendingNotes(scope).length) return;
    if (await sendWaiting(scope)) await queryClient?.invalidateQueries({ queryKey: ['/api/tasks'] });
    redraw((count) => count + 1);
  }, [scope, queryClient]);

  useEffect(() => {
    void send();
    const timer = window.setInterval(() => void send(), RETRY_MS);
    window.addEventListener('online', send);
    return () => { window.clearInterval(timer); window.removeEventListener('online', send); };
  }, [send]);

  const add = useCallback((taskId: string, text: string, title?: string) => {
    if (!scope) return;
    queueNote(scope, { id: crypto.randomUUID(), taskId, text, title });
    redraw((count) => count + 1);
    void send();
  }, [scope, send]);

  return { waiting: scope ? pendingNotes(scope) as NoteEntry[] : [], sent, add };
}
