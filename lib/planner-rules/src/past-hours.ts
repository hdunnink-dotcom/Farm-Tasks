/** A finished job with the hours everyone wrote down for it, added up. */
export type PastJob = { title: string; group: string; workType: string; hours: number; date: string };

const NUMBER = "(?:\\d+(?:[.,]\\d+)?|half|an?|one|two|three|four|five|six|seven|eight)";
const TIME = new RegExp(`(?:\\b|(?<=\\d))${NUMBER}\\s*(?:an?\\s+)?(?:h|hrs?|hours?|mins?|minutes?)\\b`, "i");
const DAYS = new RegExp(`(?<!\\b(?:in|every|within|next|last|after)\\s)\\b(?:${NUMBER}\\s+(?:an?\\s+)?(?:full\\s+)?days?|all\\s+day|whole\\s+day)\\b`, "i");

/** Whether a typed line already says how long the job takes. */
export const hoursInWords = (said: string) => TIME.test(said) || DAYS.test(said);

const plainTitle = (title: string) => title.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function pastJobs(
  entries: { taskId: string; minutes: number; workDate: string }[],
  tasks: { id: string; task: string; group: string; workType?: string | null; done: boolean }[],
): PastJob[] {
  const byTask = new Map<string, { minutes: number; date: string }>();
  for (const entry of entries) {
    const sum = byTask.get(entry.taskId) ?? { minutes: 0, date: "" };
    byTask.set(entry.taskId, { minutes: sum.minutes + entry.minutes, date: entry.workDate > sum.date ? entry.workDate : sum.date });
  }
  return tasks.flatMap((task) => {
    const sum = byTask.get(task.id);
    // A job that isn't finished doesn't show yet how long it takes.
    return task.done && sum?.minutes ? [{ title: task.task, group: task.group, workType: task.workType ?? "", hours: Math.round(sum.minutes / 15) / 4, date: sum.date }] : [];
  });
}

/** Earlier times this job was done, and other jobs of the same type of work. Newest first. */
export function pastHours(job: { title: string; group: string; workType: string }, past: PastJob[]): { same: PastJob[]; similar: PastJob[] } {
  const title = plainTitle(job.title);
  const newest = [...past].sort((a, b) => b.date.localeCompare(a.date));
  const isSame = (other: PastJob) => title !== "" && plainTitle(other.title) === title;
  return {
    same: newest.filter(isSame),
    similar: newest.filter((other) => !isSame(other) && job.workType !== "" && other.workType === job.workType && other.group === job.group),
  };
}
