/** Things a person saved on the phone, kept there until the server has them. */
export type Queued<T> = T & { queuedAt: number };

/** A job made offline may take a while to reach the server; wait this long for it. */
const WAIT_FOR_JOB_MS = 3 * 24 * 60 * 60 * 1000;

export function readOutbox<T>(key: string): Array<Queued<T>> {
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
  } catch {
    // Storage blocked: the entry is only lost if the send below also fails.
  }
}

function statusOf(error: unknown): number | null {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : null;
}

/** Sends what is waiting. Keeps entries when there is no signal; drops ones the server refuses. */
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
      sent += 1;
    } catch (error) {
      const status = statusOf(error);
      const message = error instanceof Error ? error.message : refused;
      if (status === 404 && now - entry.queuedAt < WAIT_FOR_JOB_MS) continue;
      // Sign-in renewing, a slow link or a busy server: try again later.
      if (status === 401 || status === 408 || status === 429) continue;
      if (status !== null && status >= 400 && status < 500) {
        finish();
        dropped.push({ taskId: entry.taskId, message });
      }
    }
  }
  return { sent, dropped };
}
