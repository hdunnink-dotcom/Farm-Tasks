import { addDays, weekStartOf } from './plan-layout';
import { isCalendarLinked } from '@workspace/planner-rules';

/** Where a job lands among a day's rows: the top half of a row puts it above, the bottom half below. */
export function dropSlot(pointerY: number, rows: { top: number; height: number }[]): number {
  const index = rows.findIndex((row) => pointerY < row.top + row.height / 2);
  return index < 0 ? rows.length : index;
}

/** Pixels a frame while holding near the top or bottom: slow at first, faster right at the edge. */
export function edgeSpeed(depth: number): number {
  return Math.round(2 + Math.max(0, Math.min(1, depth)) * 5);
}

/** The week to jump to when holding at an edge, or null when that would go before this week or past the do-by. */
export function weekJump(direction: -1 | 1, weekStart: string, today: string, doBy: string): string | null {
  const next = addDays(weekStart, direction * 7);
  if (direction < 0 && next < weekStartOf(today)) return null;
  if (direction > 0 && doBy && next > doBy) return null;
  return next;
}

/** The day's order with `id` put before `beforeId`, or last. */
export function insertAt(ids: string[], id: string, beforeId: string | null): string[] {
  const list = ids.filter((item) => item !== id);
  const at = beforeId ? list.indexOf(beforeId) : -1;
  list.splice(at < 0 ? list.length : at, 0, id);
  return list;
}

export function canLift(
  task: { done: boolean; fixedDate?: boolean; source: string; reviewStatus?: string },
  isHarnold: boolean,
): { ok: true } | { ok: false; reason: string } {
  if (task.done) return { ok: false, reason: 'This job is done.' };
  if (!isHarnold && (task.fixedDate || isCalendarLinked(task))) return { ok: false, reason: 'This job has a fixed date. Ask Harnold to move it.' };
  if (!isHarnold && task.reviewStatus === 'pending') return { ok: false, reason: 'Harnold has to check this job before it can move.' };
  return { ok: true };
}
