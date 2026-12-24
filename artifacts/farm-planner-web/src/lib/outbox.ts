/** Things a person saved on the phone, kept there until the server has them. */
export type Queued<T> = T & { queuedAt: number };

/** A job made offline may take a while to reach the server; wait this long for it. */
const WAIT_FOR_JOB_MS = 3 * 24 * 60 * 60 * 1000;

/** What the phone had no room for. It is still sent, as long as the app stays open. */
const unstored = new Map<string, unknown[]>();

export function readOutbox<T>(key: string): Array<Queued<T>> {
  const held = unstored.get(key);
  if (held) return held as Array<Queued<T>>;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export function writeOutbox<T>(key: string, entries: Array<Queued<T>>): void {
  try {
    if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
    else localStorage.removeItem(key);
    unstored.delete(key);
  } catch {
    unstored.set(key, entries);
  }
}

/** What the server would not take, kept on the phone with the reason until the person deals with it. */
export type Refused<T> = Queued<T> & { message: string };
const refusedKey = (key: string) => `${key}:refused`;
export const REFUSED_EVENT = 'farm-outbox-refused';

export function readRefused<T>(key: string): Array<Refused<T>> {
  return readOutbox<T & { message: string }>(refusedKey(key));
}

/** Puts a refused entry on the list in place of the same one, or takes it off when there is no message. */
export function setRefused<T>(key: string, same: (a: T, b: T) => boolean, entry: Queued<T>, message?: string): void {
  const before = readRefused<T>(key);
  const others = before.filter((item) => !same(item, entry));
  if (message === undefined && others.length === before.length) return;
  writeOutbox<T & { message: string }>(refusedKey(key), message === undefined ? others : [...others, { ...entry, message }]);
  window.dispatchEvent(new Event(REFUSED_EVENT));
}

function statusOf(error: unknown): number | null {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : null;
}

/** Sends what is waiting. Keeps entries when there is no signal; ones the server refuses go on the refused list. */
export async function flushOutbox<T extends { taskId: string }>(
  key: string,
  same: (a: T, b: T) => boolean,
  send: (entry: Queued<T>) => Promise<unknown>,
  now: number,
  refused: string,
): Promise<{ sent: number; dropped: Array<{ taskId: string; message: string }> }> {
  const dropped: Array<{ taskId: string; message: string }> = [];
  let sent = 0;
  for (const entry of readOutbox<T>(key)) {
    const finish = () => writeOutbox<T>(key, readOutbox<T>(key).filter((item) => !(same(item, entry) && item.queuedAt === entry.queuedAt)));
    try {
      await send(entry);
      finish();
      setRefused<T>(key, same, entry);
      sent += 1;
    } catch (error) {
      const status = statusOf(error);
      const message = error instanceof Error ? error.message : refused;
      if (status === 404 && now - entry.queuedAt < WAIT_FOR_JOB_MS) continue;
      // Sign-in renewing, a slow link or a busy server: try again later.
      if (status === 401 || status === 408 || status === 429) continue;
      if (status !== null && status >= 400 && status < 500) {
        setRefused<T>(key, same, entry, message);
        finish();
        dropped.push({ taskId: entry.taskId, message });
      }
    }
  }
  return { sent, dropped };
}
