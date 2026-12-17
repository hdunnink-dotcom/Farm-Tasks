/** When I started each job on this phone (Doing it now), so Done can suggest the hours even offline. */
const KEY = 'farm-job-starts';
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;
const QUARTER_MS = 15 * 60 * 1000;

function read(): Record<string, number> {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

function write(starts: Record<string, number>): void {
  try { localStorage.setItem(KEY, JSON.stringify(starts)); } catch { /* storage blocked */ }
}

export function rememberStart(taskId: string, at = Date.now()): void {
  const kept = Object.fromEntries(Object.entries(read()).filter(([, time]) => at - time < KEEP_MS));
  write({ ...kept, [taskId]: at });
}

export function startOf(taskId: string): number | null {
  return read()[taskId] ?? null;
}

export function forgetStart(taskId: string): void {
  const { [taskId]: _gone, ...rest } = read();
  write(rest);
}

/** Hours since the start, to the nearest quarter, at least a quarter. Nothing past 16 hours. */
export function suggestHours(startMs: number | null, now: number): number | null {
  if (startMs === null) return null;
  const elapsed = now - startMs;
  if (elapsed < 0 || elapsed > 16 * 60 * 60 * 1000) return null;
  return Math.max(1, Math.round(elapsed / QUARTER_MS)) / 4;
}
