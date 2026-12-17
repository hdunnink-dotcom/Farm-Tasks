import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetFarmSettingsQueryKey, getListHoursQueryKey, listHours, setMemberTaskHours, setMyOtherHours, setMyTaskHours, useGetFarmSettings, type HoursEntry,
} from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { HoursView, type HoursChange } from '@/components/hours/hours-view';
import { HoursWide } from '@/components/hours/hours-wide';
import { OtherHoursForm, type OtherHoursInput } from '@/components/hours/other-hours-form';
import { TimesheetPrint } from '@/components/hours/timesheet-print';
import { useMe } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { useWideScreen } from '@/hooks/use-wide-screen';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { DEFAULT_FARM_GROUPS } from '@/lib/farm-settings-options';
import { monthStart, periodRange, shiftPeriod, type HoursMode } from '@/lib/hours-summary';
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
  const { from, to } = periodRange(mode, start);
  const params = { from, to };
  const period = useQuery({ queryKey: getListHoursQueryKey(params), queryFn: () => listHours(params), enabled: Boolean(me) });
  const settings = useGetFarmSettings({ query: { queryKey: getGetFarmSettingsQueryKey(), enabled: Boolean(me) } });
  const workTypes = settings.data?.groups?.length ? settings.data.groups : DEFAULT_FARM_GROUPS;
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

  const edit = async (entry: HoursEntry, { hours, activity, note }: HoursChange) => {
    try {
      if (isHarnold) {
        await setMemberTaskHours(entry.memberId, entry.taskId, { date: entry.date, hours, activity, note });
      } else if (isOther(entry)) {
        await setMyOtherHours({ date: entry.date, hours, category: entry.category, activity, note });
        // The id holds the activity, so a new activity is a new entry: take the old one away.
        if (hours > 0 && activity !== entry.activity) {
          await setMyOtherHours({ date: entry.date, hours: 0, category: entry.category, activity: entry.activity });
        }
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

  const otherHours = (
    <section>
      <h2 className="detail-label mb-2">Hours not on a job</h2>
      <OtherHoursForm today={today} earliest={isHarnold ? '' : shiftDay(today, -HOURS_DAYS_BACK)} workTypes={workTypes} onSave={addOther} />
    </section>
  );

  return (
    <PlannerShell>
      <div className={`page-enter mx-auto w-full px-4 py-5 md:px-8 md:py-8 ${wide ? 'max-w-[2400px]' : 'max-w-3xl'}`}>
        {printing && mode === 'month' && (
          <TimesheetPrint monthStart={start} entries={period.data?.entries ?? []} memberId={printing === 'all' ? null : printing} preparedOn={today} />
        )}
        <div className="print:hidden">
        <PageHeader eyebrow="Timesheet" title="Hours" />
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
              onPrint={(memberId) => setPrinting(memberId ?? 'all')}
            />
            <div className="xl:ml-auto xl:w-1/3">{otherHours}</div>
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
            />
            {otherHours}
          </div>
        )}
        </div>
      </div>
    </PlannerShell>
  );
}
