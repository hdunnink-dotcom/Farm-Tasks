import { useState } from 'react';
import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getListHoursQueryKey, listHours, setMemberTaskHours, setMyTaskHours, type HoursEntry } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { HoursView, type HoursChange } from '@/components/hours/hours-view';
import { useMe } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { weekStart } from '@/lib/hours-week';
import { shiftDay } from '@/lib/my-hours';

/** The hours week, like the Jibble timesheet: the team for Harnold, your own for crew. */
export default function HoursPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const today = aucklandDate(new Date());
  const [monday, setMonday] = useState(() => weekStart(today));
  const params = { from: monday, to: shiftDay(monday, 6) };
  const period = useQuery({ queryKey: getListHoursQueryKey(params), queryFn: () => listHours(params), enabled: Boolean(me) });
  const queryClient = useQueryClient();

  const edit = async (entry: HoursEntry, { hours, activity, note }: HoursChange) => {
    const input = { date: entry.date, hours, activity, note };
    try {
      if (me?.isManager) await setMemberTaskHours(entry.memberId, entry.taskId, input);
      else await setMyTaskHours(entry.taskId, input);
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the hours.'));
    }
    toast({ title: hours ? 'Hours saved.' : 'Hours removed.' });
    void queryClient.invalidateQueries({ queryKey: ['/api/hours'] });
    void queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
  };

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-3xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Timesheet" title="Hours" />
        {!me ? null : period.isError ? (
          <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(period.error, 'Could not load the hours.')}</p>
        ) : (
          <HoursView
            isHarnold={Boolean(me.isManager)}
            meId={me.clerkId}
            today={today}
            monday={monday}
            entries={period.data?.entries ?? []}
            history={period.data?.history ?? []}
            onWeek={(by) => setMonday((current) => shiftDay(current, by * 7))}
            onEdit={edit}
          />
        )}
      </div>
    </PlannerShell>
  );
}
