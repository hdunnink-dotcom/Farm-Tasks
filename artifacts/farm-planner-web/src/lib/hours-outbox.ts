/**
 * Hours wait here on the phone until the server has them, so a Done with no
 * signal still reaches the timesheet. One entry a job and day: the newest wins.
 */
export type HoursEntry = { taskId: string; date: string; hours: number };
export type QueuedHours = HoursEntry & { queuedAt: number };

/** A job made offline may take a while to reach the server; wait this long for it. */
const WAIT_FOR_JOB_MS = 3 * 24 * 60 * 60 * 1000;
const key = (scope: string) => `farm-hours-outbox:${scope}`;

function read(scope: string): QueuedHours[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key(scope)) ?? '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function write(scope: string, entries: QueuedHours[]): void {
  try {
    if (entries.length) localStorage.setItem(key(scope), JSON.stringify(entries));
    else localStorage.removeItem(key(scope));
  } catch {
    // Storage blocked: the hours are only lost if the send below also fails.
  }
}

export function pendingHours(scope: string): QueuedHours[] {
  return read(scope);
}

export function queueHours(scope: string, entry: HoursEntry, now = Date.now()): void {
  const others = read(scope).filter((item) => item.taskId !== entry.taskId || item.date !== entry.date);
  write(scope, [...others, { ...entry, queuedAt: now }]);
}

function statusOf(error: unknown): number | null {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : null;
}

/** Sends what is waiting. Keeps entries when there is no signal; drops ones the server refuses. */
export async function flushHours(
  scope: string,
  send: (entry: HoursEntry) => Promise<unknown>,
  now = Date.now(),
): Promise<{ sent: number; dropped: Array<{ taskId: string; message: string }> }> {
  const dropped: Array<{ taskId: string; message: string }> = [];
  let sent = 0;
  for (const entry of read(scope)) {
    const finish = () => write(scope, read(scope).filter((item) => !(item.taskId === entry.taskId && item.date === entry.date && item.queuedAt === entry.queuedAt)));
    try {
      await send({ taskId: entry.taskId, date: entry.date, hours: entry.hours });
      finish();
      sent += 1;
    } catch (error) {
      const status = statusOf(error);
      const message = error instanceof Error ? error.message : 'The hours were not saved.';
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
