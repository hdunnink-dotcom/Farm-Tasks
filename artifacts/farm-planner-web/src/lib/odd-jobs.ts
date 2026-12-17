/** People Harnold marked "Odd jobs only" stay out of the way until they have a job. */
type Person = { clerkId: string; displayName: string; oddJobs?: boolean };

/** Board rows: odd jobs people only when they have a job in the days shown. */
export function boardWorkers<T extends Person>(workers: T[], tasksByDayAndPerson: Record<string, unknown[]>, dates: string[]): T[] {
  return workers.filter((worker) => !worker.oddJobs || dates.some((date) => (tasksByDayAndPerson[`${date}_${worker.clerkId}`]?.length ?? 0) > 0));
}

/** Pickers: odd jobs people last. */
export function pickerWorkers<T extends Person>(workers: T[]): T[] {
  return [...workers.filter((worker) => !worker.oddJobs), ...workers.filter((worker) => worker.oddJobs)];
}

/** "Lou (odd jobs)" in a picker; the saved name stays "Lou". */
export function workerLabel(worker: Person): string {
  return worker.oddJobs ? `${worker.displayName} (odd jobs)` : worker.displayName;
}
