import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getListHoursQueryKey, listHours, setMyClock, type ClockInput, type HoursPeriod } from '@workspace/api-client-react';
import { PINS_QUERY_KEY, serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { clockDay, notFinished } from '@/lib/clock-day';
import { flushClock, pendingClock, queueClock } from '@/lib/clock-outbox';
import { shiftDay } from '@/lib/my-hours';

const RETRY_MS = 60_000;
/** How far back a day that was never finished is asked about. */
const DAYS_BACK = 6;
const storeKey = (scope: string) => `farm-clock:${scope}`;

/** The days this phone loaded last, so opening without signal does not ask to clock in again. */
function kept(scope: string | null): HoursPeriod | undefined {
  try {
    const stored = JSON.parse((scope && localStorage.getItem(storeKey(scope))) || 'null') as HoursPeriod | null;
    return Array.isArray(stored?.clocks) && Array.isArray(stored.entries) ? stored : undefined;
  } catch {
    return undefined;
  }
}

const statusOf = (cause: unknown) => (cause as { status?: number } | null)?.status;
const atMost = (work: Promise<unknown>, ms: number) => Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms))]);
let sending: Promise<unknown> | null = null;

/** My clock and hours of the last week, and changing them, with or without signal. */
export function useClock(scope: string | null, today: string) {
  const queryClient = useQueryClient();
  const [, redraw] = useState(0);
  const params = { from: shiftDay(today, -DAYS_BACK), to: today, memberId: scope ?? '' };
  const query = useQuery({
    queryKey: [...getListHoursQueryKey(params), 'clock'],
    enabled: Boolean(scope),
    queryFn: async () => {
      const result = { ...(await listHours(params)), history: [] };
      try { localStorage.setItem(storeKey(scope!), JSON.stringify(result)); } catch { /* It just isn't kept for later. */ }
      return result;
    },
    initialData: () => kept(scope),
    initialDataUpdatedAt: 0,
  });

  const send = useCallback(async () => {
    if (!scope || !pendingClock(scope).length) return;
    if (sending) await sending;
    sending = flushClock(scope, async (input) => {
      let submitted: boolean;
      try {
        ({ submitted } = await setMyClock(input));
      } catch (cause) {
        throw Object.assign(new Error(serverMessage(cause, 'Your time was not saved.')), { status: statusOf(cause) });
      }
      if (input.submitHours !== undefined) {
        toast(submitted ? { title: 'Submitted. Thank you.' } : { title: 'Saved, but not submitted: there are other hours on this day. Check it on the Hours page.', variant: 'destructive' });
      }
      // The new day has to be here before the one on the phone goes.
      await atMost(queryClient.invalidateQueries({ queryKey: ['/api/hours'] }), 5000);
      void queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
      void queryClient.invalidateQueries({ queryKey: PINS_QUERY_KEY });
    }).then(({ dropped }) => dropped.forEach(({ message }) => toast({ title: `Not saved: ${message}`, variant: 'destructive' })));
    try { await sending; } finally { sending = null; }
    redraw((count) => count + 1);
  }, [scope, queryClient]);

  useEffect(() => {
    void send();
    const timer = window.setInterval(() => void send(), RETRY_MS);
    window.addEventListener('online', send);
    return () => { window.clearInterval(timer); window.removeEventListener('online', send); };
  }, [send]);

  const waiting = scope ? pendingClock(scope) : [];
  const save = useCallback((input: ClockInput) => {
    if (!scope) return;
    queueClock(scope, input);
    redraw((count) => count + 1);
    void send();
  }, [scope, send]);
  return {
    /** The phone has seen this person's days at least once. */
    ready: Boolean(query.data) || query.isError,
    data: query.data, waiting, save,
    day: (date: string) => clockDay(query.data, scope ?? '', date, waiting),
    unfinished: scope ? notFinished(query.data, scope, today, waiting) : null,
  };
}
