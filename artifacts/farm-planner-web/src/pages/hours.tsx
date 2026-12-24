import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getListFarmTasksQueryKey, getListHoursQueryKey, listFarmTasks, listHours, setMemberTaskHours, setMyOtherHours, setMyTaskHours, submitMyDay,
  type FarmTask, type HoursEntry,
} from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { HoursView, type HoursChange } from '@/components/hours/hours-view';
import { HoursWide } from '@/components/hours/hours-wide';
import { MonthPanel } from '@/components/hours/month-panel';
import { MyDay } from '@/components/hours/my-day';
import type { OtherHoursInput } from '@/components/hours/other-hours-form';
import { TimesheetPrint } from '@/components/hours/timesheet-print';
import { useMe } from '@/hooks/use-me';
import { useHours } from '@/hooks/use-hours';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { useWideScreen } from '@/hooks/use-wide-screen';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { useWorkTypes } from '@/hooks/use-work-types';
import { monthStart, periodRange, shiftPeriod, type HoursMode } from '@/lib/hours-summary';
import { jobsWithoutHours } from '@/lib/day-check';
import { weekStart } from '@/lib/hours-week';
import { HOURS_DAYS_BACK, shiftDay } from '@/lib/my-hours';

const isOther = (entry: HoursEntry) => entry.taskId.startsWith('other-');

/**
 * The hours page. Crew see their own week. Harnold sees the team; on a PC he also
 * gets the month, the work by job and the timesheets to print.
 */
export default function HoursPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const today = aucklandDate(new Date());
  const isHarnold = Boolean(me?.isManager);
  const wide = useWideScreen() && isHarnold;
  const [mode, setMode] = useState<HoursMode>('week');
  const [start, setStart] = useState(() => weekStart(today));
  /** 'all' or a member id while the timesheets are printing. */
  const [printing, setPrinting] = useState<string | null>(null);
  const [myDate, setMyDate] = useState(today);
  const { from, to } = periodRange(mode, start);
  const params = { from, to };
  const period = useQuery({ queryKey: getListHoursQueryKey(params), queryFn: () => listHours(params), enabled: Boolean(me) });
  const workTypes = useWorkTypes(Boolean(me));
  const dayParams = { from: myDate, to: myDate, memberId: me?.clerkId };
  const myDay = useQuery({ queryKey: getListHoursQueryKey(dayParams), queryFn: () => listHours(dayParams), enabled: Boolean(me) });
  const taskParams = { includeDone: true };
  const jobs = useQuery({ queryKey: getListFarmTasksQueryKey(taskParams), queryFn: () => listFarmTasks(taskParams), enabled: Boolean(me) });
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!wide && mode === 'month') {
      setMode('week');
      setStart(weekStart(today));
    }
  }, [wide, mode, today]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done);
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [printing]);

  const switchMode = (next: HoursMode) => {
    if (next === mode) return;
    if (next === 'month') setStart(monthStart(start));
    else {
      const end = periodRange('month', start).to;
      setStart(weekStart(today < end ? today : end));
    }
    setMode(next);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
    void queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
  };

  // Sends hours still waiting on this phone, so they are in the day before it is submitted.
  useHours(me?.clerkId ?? null, true, refresh);

  const edit = async (entry: HoursEntry, { hours, activity, note, category }: HoursChange) => {
    try {
      if (isHarnold) {
        await setMemberTaskHours(entry.memberId, entry.taskId, { date: entry.date, hours, activity, note, ...(category ? { category } : {}) });
      } else if (isOther(entry)) {
        // Names the entry it changes; the server moves it when the activity is new.
        await setMyOtherHours({ date: entry.date, hours, category: category ?? entry.category, activity, note, replacesTaskId: entry.taskId });
      } else {
        await setMyTaskHours(entry.taskId, { date: entry.date, hours, activity, note });
      }
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: hours ? 'Hours saved.' : 'Hours removed.' });
    refresh();
  };

  const addOther = async (input: OtherHoursInput) => {
    try {
      await setMyOtherHours(input);
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: 'Hours saved.' });
    void queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
  };

  const addJobHours = async (task: FarmTask, hours: number) => {
    try {
      await setMyTaskHours(task.id, { date: myDate, hours });
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: 'Hours saved.' });
    refresh();
  };

  const submit = async (hours: number) => {
    try {
      await submitMyDay({ date: myDate, hours });
    } catch (cause) {
      void queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
      throw new Error(serverMessage(cause, 'Could not submit your hours.'));
    }
    toast({ title: 'Submitted. Thank you.' });
    await queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
  };

  const mine = (myDay.data?.entries ?? []).filter((entry) => entry.memberId === me?.clerkId);
  const checkDay = me && (myDay.isError ? (
    <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(myDay.error, 'Could not load your day.')}</p>
  ) : (
    <MyDay
      date={myDate}
      today={today}
      earliest={isHarnold ? '' : shiftDay(today, -HOURS_DAYS_BACK)}
      entries={mine}
      jobs={jobsWithoutHours(jobs.data?.tasks ?? [], me.clerkId, myDate, mine)}
      submittedHours={myDay.data?.days?.find((day) => day.memberId === me.clerkId)?.hours ?? null}
      workTypes={workTypes}
      loading={!myDay.data}
      onDate={setMyDate}
      onEdit={edit}
      onAddJob={addJobHours}
      onAddOther={addOther}
      onSubmit={submit}
    />
  ));

  return (
    <PlannerShell>
      <div className={`page-enter mx-auto w-full px-4 py-5 md:px-8 md:py-8 ${wide ? 'max-w-[2400px]' : 'max-w-3xl'}`}>
        {printing && mode === 'month' && (
          <TimesheetPrint monthStart={start} entries={period.data?.entries ?? []} memberId={printing === 'all' ? null : printing} preparedOn={today} />
        )}
        <div className="print:hidden">
        <PageHeader eyebrow="Timesheet" title="Hours" />
        {checkDay && <div className="mb-6 max-w-3xl">{checkDay}</div>}
        {!me ? null : period.isError ? (
          <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(period.error, 'Could not load the hours.')}</p>
        ) : wide ? (
          <div className="space-y-5">
            <HoursWide
              meId={me.clerkId}
              today={today}
              mode={mode}
              start={start}
              entries={period.data?.entries ?? []}
              history={period.data?.history ?? []}
              onMode={switchMode}
              onPeriod={(by) => setStart((current) => shiftPeriod(mode, current, by))}
              onEdit={edit}
              workTypes={workTypes}
              submitted={period.data?.days}
              onPrint={(memberId) => setPrinting(memberId ?? 'all')}
              loading={!period.data}
              monthPanel={me.isHarnold ? <MonthPanel key={start} month={start.slice(0, 7)} /> : null}
            />
          </div>
        ) : (
          <div className="space-y-5">
            <HoursView
              isHarnold={isHarnold}
              meId={me.clerkId}
              today={today}
              monday={start}
              entries={period.data?.entries ?? []}
              history={period.data?.history ?? []}
              onWeek={(by) => setStart((current) => shiftPeriod('week', current, by))}
              onEdit={edit}
              workTypes={workTypes}
              submitted={period.data?.days}
            />
          </div>
        )}
        </div>
      </div>
    </PlannerShell>
  );
}
