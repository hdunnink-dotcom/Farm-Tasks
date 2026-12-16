import type { SheetTask } from "./farm-sheet";

export type MoveRuleTask = Pick<SheetTask, "source"> &
  Partial<Pick<SheetTask, "fixedDate" | "doBy" | "recurrence" | "reviewStatus">>;

export type MoveCheck =
  | { ok: true; changed: boolean }
  | { ok: false; status: 403 | 400; error: string };

function dateSet(dates: string[]): string[] {
  return [...new Set(dates)].sort();
}

/** True when both lists hold the same days, whatever the order or repeats. */
export function sameDates(a: string[], b: string[]): boolean {
  const left = dateSet(a);
  const right = dateSet(b);
  return left.length === right.length && left.every((date, index) => date === right[index]);
}

/**
 * Decides whether a worker may move a job from one set of days to another.
 * Dates are Pacific/Auckland YYYY-MM-DD keys, so plain string compares order them.
 * Recurrence does not matter here: a worker moves one occurrence at a time.
 */
export function checkWorkerMove(
  task: MoveRuleTask,
  fromDates: string[],
  toDates: string[],
  today: string,
): MoveCheck {
  if (sameDates(fromDates, toDates)) return { ok: true, changed: false };

  if (task.fixedDate || task.source === "Google Calendar") {
    return { ok: false, status: 403, error: "This job has a fixed date. Ask Harnold to move it." };
  }
  if (task.reviewStatus === "pending") {
    return { ok: false, status: 403, error: "Harnold has to check this job before it can move." };
  }
  const to = dateSet(toDates);
  const from = dateSet(fromDates);
  // Putting an unplanned job on a day is planning, not adding days.
  if (from.length > 0 && from.length !== to.length) {
    return { ok: false, status: 403, error: "Ask Harnold to add or remove days." };
  }
  if (to.some((date) => date < today)) {
    return { ok: false, status: 400, error: "Pick today or a later day." };
  }
  const doBy = task.doBy?.trim();
  if (doBy && to.some((date) => date > doBy)) {
    return { ok: false, status: 400, error: `This job must be done by ${doBy}.` };
  }
  return { ok: true, changed: true };
}
