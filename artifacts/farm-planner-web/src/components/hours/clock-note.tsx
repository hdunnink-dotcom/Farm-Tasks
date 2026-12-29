import type { ClockDay, JobTimeEntry } from '@workspace/api-client-react';
import { clockGap, quarterHours, spanText, workedMinutes, type ClockTimes } from '@workspace/planner-rules';
import { hoursText } from '@/lib/hours-week';

export const clockTimes = (day: ClockDay): ClockTimes => ({ start: day.start, finish: day.finish || null, breakMinutes: day.breakMinutes });

/** What to check on a day for a manager, or blank when the clock and the job hours agree. */
export function clockFlag(day: ClockDay | undefined, jobHours: number, today: string): string {
  if (!day) return '';
  const times = clockTimes(day);
  const worked = workedMinutes(times);
  if (worked === null) return day.date < today ? 'Clocked in and never out' : '';
  return clockGap(times, jobHours) ? `${hoursText(quarterHours(worked))} h on the clock, ${hoursText(jobHours)} h on jobs` : '';
}

export function ClockMark({ flag }: { flag: string }) {
  return flag ? <span role="img" aria-label={flag} title={flag} className="ml-1 text-xs text-[hsl(5_61%_42%)]">◷</span> : null;
}

/** Start, finish and break of a day, what is not on a job, and the time on each job. */
export function ClockNote({ clock, jobHours, jobTimes = [] }: { clock?: ClockDay; jobHours: number; jobTimes?: JobTimeEntry[] }) {
  if (!clock && !jobTimes.length) return null;
  const times = clock && clockTimes(clock);
  const worked = times ? workedMinutes(times) : null;
  const gap = times ? clockGap(times, jobHours) : null;
  return (
    <div data-testid="clock-note" className="text-xs text-[hsl(var(--muted-foreground))]">
      {times && <p>{spanText(times)}{worked !== null && `: ${hoursText(quarterHours(worked))} h on the clock`}{clock.changedByName && ` (changed by ${clock.changedByName})`}</p>}
      {Boolean(gap) && <p className="font-semibold text-[hsl(5_61%_42%)]">{gap! > 0 ? `${hoursText(gap!)} h not on a job` : `${hoursText(-gap!)} h more on jobs than on the clock`}</p>}
      {jobTimes.length > 0 && <p>On it: {jobTimes.map((time) => `${time.taskTitle} ${spanText({ start: time.start, finish: time.finish || null, breakMinutes: 0 }).replace(/, no break$/, '').replace(/^in at/, 'from')}`).join('; ')}</p>}
    </div>
  );
}
