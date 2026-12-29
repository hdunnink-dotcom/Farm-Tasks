import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getListFarmTasksQueryKey, getListHoursQueryKey, listFarmTasks, listHours, setMemberClock, setMemberOtherHours, setMemberTaskHours, setMyClock, setMyOtherHours, setMyTaskHours, submitMyDay,
  type FarmTask, type HoursEntry,
} from '@workspace/api-client-react';
import { aucklandDate, type ClockTimes } from '@workspace/planner-rules';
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
import { useWorkers } from '@/hooks/use-workers';
import { useWorkTypes } from '@/hooks/use-work-types';
import { monthStart, periodRange, shiftPeriod, type HoursMode } from '@/lib/hours-summary';
import { jobsWithoutHours } from '@/lib/day-check';
import { weekStart } from '@/lib/hours-week';
import { HOURS_DAYS_BACK, shiftDay } from '@/lib/my-hours';

const isOther = (entry: HoursEntry) => entry.taskId.startsWith('other-');

/**
 * The hours page. Crew see their own week. Harnold sees the team and can add and
 * change anyone's hours in the day card; on a PC he also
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
  /** Whose day the card shows; blank for my own. */
  const [whose, setWhose] = useState('');
  const card = useRef<HTMLDivElement>(null);
  const workers = useWorkers(isHarnold).data;
  const team = (workers ?? []).filter((worker) => worker.status === 'active')
    .map((worker) => ({ id: worker.clerkId, name: worker.displayName })).sort((a, b) => a.name.localeCompare(b.name));
  const other = isHarnold ? team.find((person) => person.id === whose && person.id !== me?.clerkId) : undefined;
  const dayOwner = other?.id ?? me?.clerkId;
  const { from, to } = periodRange(mode, start);
  const params = { from, to };
  const period = useQuery({ queryKey: getListHoursQueryKey(params), queryFn: () => listHours(params), enabled: Boolean(me) });
  const workTypes = useWorkTypes(Boolean(me));
  const dayParams = { from: myDate, to: myDate, memberId: dayOwner };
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
      await (other ? setMemberOtherHours(other.id, input) : setMyOtherHours(input));
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: 'Hours saved.' });
    void queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
  };

  const addJobHours = async (task: FarmTask, hours: number) => {
    try {
      await (other ? setMemberTaskHours(other.id, task.id, { date: myDate, hours }) : setMyTaskHours(task.id, { date: myDate, hours }));
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: 'Hours saved.' });
    refresh();
  };

  const setClock = async ({ start, finish, breakMinutes }: ClockTimes) => {
    const times = { date: myDate, start, finish: finish ?? '', breakMinutes };
    try {
      await (other ? setMemberClock(other.id, times) : setMyClock(times));
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the times.'));
    }
    toast({ title: start ? 'Times saved.' : 'Taken off the clock.' });
    await queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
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

  const mine = (myDay.data?.entries ?? []).filter((entry) => entry.memberId === dayOwner);
  const pickDay = (memberId: string, date: string) => {
    setWhose(memberId === me?.clerkId ? '' : memberId);
    setMyDate(date);
    card.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const checkDay = me && (myDay.isError ? (
    <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(myDay.error, 'Could not load the day.')}</p>
  ) : (
    <MyDay
      key={dayOwner}
      person={other?.name}
      date={myDate}
      today={today}
      earliest={isHarnold ? '' : shiftDay(today, -HOURS_DAYS_BACK)}
      entries={mine}
      jobs={jobsWithoutHours(jobs.data?.tasks ?? [], dayOwner ?? me.clerkId, myDate, mine)}
      allJobs={other && (jobs.data?.tasks ?? [])}
      submittedHours={myDay.data?.days?.find((day) => day.memberId === dayOwner)?.hours ?? null}
      workTypes={workTypes}
      loading={!myDay.data}
      onDate={setMyDate}
      onEdit={edit}
      onAddJob={addJobHours}
      onAddOther={addOther}
      onSubmit={submit}
      clock={myDay.data?.clocks?.find((day) => day.memberId === dayOwner)}
      jobTimes={(myDay.data?.jobTimes ?? []).filter((time) => time.memberId === dayOwner)}
      onClock={setClock}
    />
  ));

  return (
    <PlannerShell>
      <div className={`page-enter mx-auto w-full px-4 py-5 md:px-8 md:py-8 ${wide ? 'max-w-[2400px]' : 'max-w-3xl'}`}>
        {printing && mode === 'month' && (
          <TimesheetPrint monthStart={start} entries={period.data?.entries ?? []} clocks={period.data?.clocks} memberId={printing === 'all' ? null : printing} preparedOn={today} />
        )}
        <div className="print:hidden">
        <PageHeader eyebrow="Timesheet" title="Hours" />
        {checkDay && (
          <div ref={card} className="mb-6 max-w-3xl scroll-mt-20 space-y-2">
            {isHarnold && team.length > 1 && (
              <label className="flex items-center gap-2 text-sm">Whose hours
                <select value={other?.id ?? ''} onChange={(event) => setWhose(event.target.value)} className="min-h-11 min-w-40 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 text-base">
                  <option value="">My own</option>
                  {team.filter((person) => person.id !== me?.clerkId).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </label>
            )}
            {checkDay}
          </div>
        )}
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
              team={team}
              onPickDay={pickDay}
              clocks={period.data?.clocks}
              jobTimes={period.data?.jobTimes}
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
              people={isHarnold ? team : undefined}
              onPickDay={isHarnold ? pickDay : undefined}
              clocks={period.data?.clocks}
              jobTimes={period.data?.jobTimes}
            />
          </div>
        )}
        </div>
      </div>
    </PlannerShell>
  );
}
