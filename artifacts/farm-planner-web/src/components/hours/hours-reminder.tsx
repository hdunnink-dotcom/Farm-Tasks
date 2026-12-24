import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { getListHoursQueryKey, listHours, type FarmTask } from '@workspace/api-client-react';
import { aucklandHour, dayState, DEFAULT_WORK_DAYS, isCheckDay, taskDays } from '@workspace/planner-rules';
import type { MeResponse } from '@/hooks/use-me';
import { isMyJob } from '@/lib/day-check';
import { hoursText } from '@/lib/hours-week';

/** From this hour the planner asks to check the day's hours. */
export const ASK_FROM_HOUR = 15;

/** A line on Today and Plan at the end of a work day, until my hours are submitted. */
export function HoursReminder({ me, today, tasks }: { me: MeResponse; today: string; tasks: FarmTask[] }) {
  const [hour, setHour] = useState(() => aucklandHour(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setHour(aucklandHour(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const hasJob = tasks.some((task) => isMyJob(task, me.clerkId) && !task.skippedReason && taskDays(task).includes(today));
  const due = hour >= ASK_FROM_HOUR && isCheckDay({ workDays: me.workDays?.length ? me.workDays : DEFAULT_WORK_DAYS, oddJobs: me.oddJobs }, today, hasJob);
  const params = { from: today, to: today, memberId: me.clerkId };
  const day = useQuery({ queryKey: getListHoursQueryKey(params), queryFn: () => listHours(params), enabled: due }).data;
  if (!due || !day) return null;
  const total = day.entries.reduce((sum, entry) => sum + entry.hours, 0);
  const state = dayState(total, day.days.find((one) => one.memberId === me.clerkId)?.hours);
  if (state === 'submitted') return null;
  return (
    <Link href="/hours" data-testid="link-check-hours" className="mb-3 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-[hsl(42_74%_88%)] px-3 text-sm font-semibold">
      <span>{state === 'changed' ? 'Your hours changed. Submit them again.' : 'Check and submit your hours for today.'}</span>
      <span className="shrink-0">{hoursText(total)} h</span>
    </Link>
  );
}
