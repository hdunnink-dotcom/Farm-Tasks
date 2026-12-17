import type { FarmTask, Place, RecentSpray, SpraySetup } from '@workspace/api-client-react';
import { taskDays, type MixWarning } from '@workspace/planner-rules';
import { jobPlaces, productFor, warningsForMix } from './spray-mix';

/** One line of the spray list: a spray job on one of its days. */
export type SprayRow = {
  date: string;
  taskId: string;
  title: string;
  blocks: string;
  rates: string;
  volume: string;
  done: boolean;
  /** Done because it was skipped, not sprayed. */
  skipped: boolean;
  doneBy: string;
  priority: string;
};

/** A spray job is a job with a mix. */
export function isSprayJob(task: Pick<FarmTask, 'mix'>): boolean {
  return (task.mix?.length ?? 0) > 0;
}

function blocksOf(task: FarmTask, places: Place[]): string {
  const names = jobPlaces(task, places).map((place) => place.name);
  return names.length ? names.join(', ') : task.location.trim();
}

function ratesOf(task: FarmTask): string {
  const lines = (task.mix ?? []).map((item) => `${item.name} ${item.amount} ${item.unit}`);
  return lines.length ? `Per 100 L: ${lines.join('; ')}` : '';
}

/** A tank volume Harnold wrote in the job, such as "Tank 300 L" or "water 150 L". */
function volumeOf(task: FarmTask): string {
  const found = `${task.task} ${task.notes}`.match(/\b(?:tank|water|volume|total)\D{0,12}?(\d+(?:\.\d+)?)\s*L\b/i);
  return found ? `${found[1]} L` : '';
}

function doneByOf(task: FarmTask): string {
  if (task.skippedReason) return `Skipped by ${task.skippedByName || 'someone'}: ${task.skippedReason}`;
  if (!task.done) return '';
  return [...new Set((task.workedHours ?? []).map((entry) => entry.memberName).filter(Boolean))].join(', ');
}

/** Every spray job on each of its days from `from` to `to`, by date then title. */
export function sprayRows(tasks: FarmTask[], from: string, to: string, places: Place[]): SprayRow[] {
  const rows: SprayRow[] = [];
  for (const task of tasks) {
    if (!isSprayJob(task)) continue;
    for (const date of taskDays(task)) {
      if (date < from || date > to) continue;
      rows.push({
        date, taskId: task.id, title: task.task, blocks: blocksOf(task, places), rates: ratesOf(task),
        volume: volumeOf(task), done: task.done, skipped: Boolean(task.skippedReason), doneBy: doneByOf(task), priority: task.urgency,
      });
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

function sharesPlace(a: FarmTask, b: FarmTask): boolean {
  const aIds = a.placeIds ?? [];
  if (aIds.length) return (b.placeIds ?? []).some((id) => aIds.includes(id));
  const location = a.location.trim().toLowerCase();
  return Boolean(location) && !(b.placeIds ?? []).length && b.location.trim().toLowerCase() === location;
}

/** Open spray jobs after `fromDate` on the same blocks as `task` (or the same location when it has none). */
export function laterSprays(tasks: FarmTask[], task: FarmTask, fromDate: string): FarmTask[] {
  return tasks.filter((other) => other.id !== task.id && !other.done && isSprayJob(other)
    && taskDays(other).some((date) => date > fromDate) && sharesPlace(task, other));
}

function dayNumber(date: string): number {
  return Math.round(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000);
}

function dateOf(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Each day moved by the same number of days. */
export function shiftDates(dates: string[], days: number): string[] {
  return dates.map((date) => dateOf(dayNumber(date) + days));
}

function tagsOf(task: FarmTask, setup: SpraySetup): string[] {
  return [...new Set((task.mix ?? []).flatMap((item) => productFor(item, setup.products)?.tags ?? []))];
}

const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * The mix warnings for the job on a new day: the sprays already sent, plus the
 * other open spray jobs planned in the 30 days before that day. Then the other
 * way: each open spray planned in the 30 days after the new day is checked with
 * this job as the earlier spray, and a new gap warning names that spray.
 */
export function moveWarnings(task: FarmTask, newDate: string, tasks: FarmTask[], setup: SpraySetup, places: Place[]): MixWarning[] {
  const day = dayNumber(newDate);
  const others = tasks.filter((other) => other.id !== task.id && !other.done && isSprayJob(other));
  const planned: RecentSpray[] = others.flatMap((other) => taskDays(other)
    .filter((date) => date < newDate && dayNumber(date) >= day - 30)
    .map((date) => ({ date, placeIds: other.placeIds ?? [], tags: tagsOf(other, setup) })));
  const own = warningsForMix({ items: task.mix ?? [], task, places, setup: { ...setup, recent: [...setup.recent, ...planned] }, date: newDate });

  const moved: RecentSpray = { date: newDate, placeIds: task.placeIds ?? [], tags: tagsOf(task, setup) };
  const later = others.flatMap((other) => taskDays(other)
    .filter((date) => date > newDate && dayNumber(date) <= day + 30)
    .flatMap((date) => {
      const check = (recent: RecentSpray[]) => warningsForMix({ items: other.mix ?? [], task: other, places, setup: { ...setup, recent }, date });
      const before = new Set(check(setup.recent).map((warning) => warning.ruleId));
      return check([...setup.recent, moved])
        .filter((warning) => !before.has(warning.ruleId))
        .map((warning) => ({ ...warning, ruleId: `${warning.ruleId}:${other.id}:${date}`, message: `${other.task} (${shortDay(date)}): ${warning.message}` }));
    }));
  return [...own, ...later];
}

/** The crew's spray jobs with this phone's copy of your own jobs, which may hold changes not sent yet. */
export function withOwnJobs(crew: FarmTask[], mine: FarmTask[]): FarmTask[] {
  const own = new Map(mine.map((task) => [task.id, task]));
  const ids = new Set(crew.map((task) => task.id));
  return [...crew.map((task) => own.get(task.id) ?? task), ...mine.filter((task) => !ids.has(task.id))];
}
