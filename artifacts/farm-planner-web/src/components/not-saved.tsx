import { useEffect, useState } from 'react';
import { addCrewNote, setMyClock, setMyTaskHours, setTick } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { spanText } from '@workspace/planner-rules';
import { clockInput, refusedClock, setRefusedClock, type ClockEntry } from '@/lib/clock-outbox';
import { refusedHours, setRefusedHours } from '@/lib/hours-outbox';
import { hoursText } from '@/lib/hours-week';
import { dayLabel } from '@/lib/month-check';
import { refusedNotes, setRefusedNotes } from '@/lib/notes-outbox';
import { REFUSED_EVENT } from '@/lib/outbox';
import { fieldApi } from '@/hooks/use-field-log';
import { shoppingApi } from '@/hooks/use-shopping';
import { refusedField, sendField, setRefusedField } from '@/lib/field-outbox';
import { refusedShopping, sendShopping, setRefusedShopping } from '@/lib/shopping-outbox';
import { refusedTicks, setRefusedTicks } from '@/lib/ticks-outbox';

type Line = { key: string; what: string; text?: string; message: string; send: () => Promise<unknown>; set: (message?: string) => void };

function clockWords(entry: ClockEntry): string {
  const times = entry.start ? `${spanText({ start: entry.start, finish: entry.finish || null, breakMinutes: entry.breakMinutes })}` : 'Off the clock';
  return `${times}${entry.submitHours ? `, ${hoursText(entry.submitHours)} h` : ''}, ${dayLabel(entry.date)}`;
}

function lines(scope: string): Line[] {
  return [
    ...refusedClock(scope).map((entry): Line => {
      // The refusal reason was added on the phone and is not part of the day.
      const { message, ...day } = entry;
      return { key: day.taskId, what: clockWords(day), message, send: () => setMyClock(clockInput(day)), set: (next) => setRefusedClock(scope, day, next) };
    }),
    ...refusedHours(scope).map((entry): Line => ({
      key: `${entry.taskId}|${entry.date}`, what: `${entry.hours} h on ${entry.title ?? 'a job'}, ${dayLabel(entry.date)}`, message: entry.message,
      send: () => setMyTaskHours(entry.taskId, { date: entry.date, hours: entry.hours }), set: (message) => setRefusedHours(scope, entry, message),
    })),
    ...refusedNotes(scope).map((note): Line => ({
      key: note.id, what: `Note on ${note.title ?? 'a job'}`, text: note.text, message: note.message,
      send: () => addCrewNote(note.taskId, { id: note.id, text: note.text, writtenAt: new Date(note.queuedAt).toISOString() }), set: (message) => setRefusedNotes(scope, note, message),
    })),
    ...refusedTicks(scope).map((entry): Line => ({
      key: `${entry.listId}|${entry.taskId}|${entry.period}`, what: `${entry.done ? 'Tick' : 'Tick taken off'}, ${entry.title}`, message: entry.message,
      send: () => setTick(entry.listId, entry.taskId, { period: entry.period, done: entry.done, at: new Date(entry.queuedAt).toISOString() }), set: (message) => setRefusedTicks(scope, entry, message),
    })),
    ...refusedShopping(scope).map((entry): Line => ({
      key: `${entry.taskId}|${entry.kind}`, what: `${entry.kind === 'add' ? 'Added to' : 'Tick on'} the shopping list, ${entry.title}`, message: entry.message,
      send: () => sendShopping(entry, shoppingApi), set: (message) => setRefusedShopping(scope, entry, message),
    })),
    ...refusedField(scope).map((entry): Line => ({
      key: entry.taskId, what: entry.kind === 'check' ? `Check of ${entry.title}` : entry.title, text: entry.input.note, message: entry.message,
      send: () => sendField(entry, fieldApi), set: (message) => setRefusedField(scope, entry, message),
    })),
  ];
}

/** The clock, hours, notes, ticks, shopping and field records the server refused, such as hours for a month approved before the phone had signal. Kept until dealt with. */
export function NotSaved({ scope }: { scope: string }) {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const changed = () => redraw((count) => count + 1);
    window.addEventListener(REFUSED_EVENT, changed);
    return () => window.removeEventListener(REFUSED_EVENT, changed);
  }, []);
  const list = lines(scope);
  if (!list.length) return null;

  const again = async (line: Line) => {
    setBusy(line.key);
    try {
      await line.send();
      line.set();
    } catch (cause) {
      line.set(serverMessage(cause, 'No signal. Try again later.'));
    } finally {
      setBusy('');
    }
  };
  const button = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-sm font-semibold disabled:opacity-50';
  return (
    <section data-testid="not-saved" className="mx-4 mt-4 rounded-xl bg-[hsl(42_74%_88%)] p-4 text-sm text-[hsl(var(--foreground))] print:hidden md:mx-8">
      <h2 className="font-semibold">Not saved yet</h2>
      <p>These are only on this phone. Tell Harnold, or try again.</p>
      <ul className="mt-2 space-y-3">
        {list.map((line) => (
          <li key={line.key}>
            <p className="font-semibold">{line.what}</p>
            {line.text && <p className="whitespace-pre-wrap">{line.text}</p>}
            <p>{line.message}</p>
            <div className="mt-1 flex gap-2">
              <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void again(line)}>{busy === line.key ? 'Sending…' : 'Try again'}</button>
              <button type="button" className={button} disabled={Boolean(busy)} onClick={() => line.set()}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
