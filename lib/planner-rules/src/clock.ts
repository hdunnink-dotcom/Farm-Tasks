/** A day on the clock. Times are farm time as "08:02"; no finish means still at work. */
export type ClockTimes = { start: string; finish: string | null; breakMinutes: number };
/** Time a person was on a job, from "I'm on it". No finish means still on it, or never taken off. */
export type JobTime = { taskId: string; start: string; finish: string | null };

export const LONGEST_DAY_HOURS = 16;
export const BREAK_CHOICES = [0, 15, 30, 45, 60];
/** A longer day than this has an unpaid lunch break. */
const BREAK_AFTER_MINUTES = 4 * 60;
const USUAL_START = "08:00";
const USUAL_DAY_MINUTES = 8 * 60 + 30;

const timeFormat = new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function aucklandTime(now: Date): string {
  const parts = timeFormat.formatToParts(now);
  const part = (type: string) => (parts.find((one) => one.type === type)?.value ?? "0").padStart(2, "0");
  return `${part("hour")}:${part("minute")}`;
}

/** Minutes after midnight, or null when it is not a time. */
export function minuteOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

const timeAt = (minute: number) => {
  const inDay = Math.max(0, Math.min(23 * 60 + 59, minute));
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
};

/** Minutes from start to finish, or null when that is not a day. */
export function clockSpan(start: string, finish: string | null): number | null {
  const from = minuteOf(start);
  const to = finish === null ? null : minuteOf(finish);
  return from === null || to === null || to <= from ? null : to - from;
}

/** Minutes worked, without the break. Null while still at work. */
export function workedMinutes(day: ClockTimes): number | null {
  const span = clockSpan(day.start, day.finish);
  return span === null ? null : Math.max(0, span - day.breakMinutes);
}

export const breakFor = (spanMinutes: number): number => (spanMinutes > BREAK_AFTER_MINUTES ? 30 : 0);

/** The reason these times can't be saved, or null. */
export function clockProblem(day: ClockTimes): string | null {
  if (minuteOf(day.start) === null) return "Give the start as a time, such as 08:00.";
  if (day.finish === null) return null;
  if (minuteOf(day.finish) === null) return "Give the finish as a time, such as 16:30.";
  const span = clockSpan(day.start, day.finish);
  if (span === null) return "The finish has to be after the start.";
  if (day.breakMinutes < 0 || day.breakMinutes >= span) return "The break is as long as the day.";
  if (span - day.breakMinutes > LONGEST_DAY_HOURS * 60) return `That is more than ${LONGEST_DAY_HOURS} hours of work. Check the times.`;
  return null;
}

/** Hours are kept in quarters. */
export const quarterHours = (minutes: number): number => Math.round(minutes / 15) / 4;

const short = (time: string) => time.replace(/^0/, "");

/** "8:02 to 16:32, 30 min break" */
export function spanText(day: ClockTimes): string {
  if (day.finish === null) return `in at ${short(day.start)}`;
  return `${short(day.start)} to ${short(day.finish)}, ${day.breakMinutes ? `${day.breakMinutes} min break` : "no break"}`;
}

/** Clocked hours that are on no job. Below zero: more on jobs than on the clock. Null while still at work. */
export function clockGap(day: ClockTimes, jobHours: number): number | null {
  const worked = workedMinutes(day);
  return worked === null ? null : Math.round((quarterHours(worked) - jobHours) * 100) / 100;
}

/** Minutes on each job inside the day. A job left on counts only once the finish is known. */
export function timedMinutes(times: JobTime[], day: { start: string; finish: string | null }): Record<string, number> {
  const from = minuteOf(day.start) ?? 0;
  const to = day.finish === null ? null : minuteOf(day.finish);
  const minutes: Record<string, number> = {};
  for (const time of times) {
    const ended = time.finish === null ? to : minuteOf(time.finish);
    const start = minuteOf(time.start);
    if (ended === null || start === null) continue;
    const spent = Math.min(ended, to ?? ended) - Math.max(start, from);
    if (spent > 0) minutes[time.taskId] = (minutes[time.taskId] ?? 0) + spent;
  }
  return minutes;
}

export type ShareJob = {
  id: string;
  /** Hours the person filled in; these stay as they are. */
  fixed: number | null;
  /** Minutes from I'm on it. */
  timed: number;
  /** Planned hours. */
  estimate: number | null;
};

/** Splits quarters by weight, the largest remainders first, so they always add up. */
function split(quarters: number, weights: number[]): number[] {
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (!sum || quarters <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (quarters * weight) / sum);
  const parts = exact.map(Math.floor);
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  const left = quarters - parts.reduce((total, part) => total + part, 0);
  for (const { index } of order.slice(0, left)) parts[index]! += 1;
  return parts;
}

/**
 * Shares the hours of a day out over its jobs, so a person only corrects what is wrong:
 * what they filled in stays, timed jobs come next, and the planned hours decide the rest.
 * Half an hour or more next to timed jobs stays open, for the small jobs in between, unless all of it is to go on the jobs.
 */
export function shareHours(dayHours: number, jobs: ShareJob[], all = false): Record<string, number> {
  const shared: Record<string, number> = {};
  for (const job of jobs) shared[job.id] = job.fixed ?? 0;
  let left = Math.max(0, Math.round((dayHours - jobs.reduce((sum, job) => sum + (job.fixed ?? 0), 0)) * 4));
  const open = jobs.filter((job) => job.fixed === null);
  const timed = open.filter((job) => Math.round(job.timed / 15) > 0);
  const untimed = open.filter((job) => !timed.includes(job));
  const give = (to: ShareJob[], parts: number[]) => to.forEach((job, index) => { shared[job.id]! += parts[index]! / 4; });

  const timedQuarters = timed.map((job) => Math.round(job.timed / 15));
  const timedSum = timedQuarters.reduce((sum, quarters) => sum + quarters, 0);
  if (timedSum >= left || (!untimed.length && (all || left - timedSum < 2))) {
    give(timed, split(left, timedQuarters));
    if (timed.length) left = 0;
  } else {
    give(timed, timedQuarters);
    left -= timedSum;
  }
  const known = untimed.map((job) => job.estimate ?? 0).filter((hours) => hours > 0);
  const average = known.length ? known.reduce((sum, hours) => sum + hours, 0) / known.length : 1;
  give(untimed, split(left, untimed.map((job) => job.estimate || average)));
  return shared;
}

/** Start and finish to offer when a day is filled in or finished. Now is only for today. */
export function suggestDay({ times, start, now }: { times: JobTime[]; start: string | null; now: string | null }): { start: string; finish: string } {
  const starts = times.map((time) => time.start).sort();
  const ends = times.flatMap((time) => time.finish ?? []).sort();
  const first = start ?? starts[0] ?? (now !== null && now < USUAL_START ? now : USUAL_START);
  const last = now ?? (ends.at(-1) && ends.at(-1)! > first ? ends.at(-1)! : timeAt(minuteOf(first)! + USUAL_DAY_MINUTES));
  return { start: first, finish: last };
}
