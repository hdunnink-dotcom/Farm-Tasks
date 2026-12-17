import { useCallback, useEffect, useRef } from 'react';
import { setMyTaskHours } from '@workspace/api-client-react';
import { toast } from '@/hooks/use-toast';
import { flushHours, queueHours, type HoursEntry } from '@/lib/hours-outbox';

const RETRY_MS = 60_000;

/** Records my hours through the phone's outbox and sends them whenever there is signal. */
export function useHours(scope: string | null, online: boolean, refresh: () => unknown) {
  const busy = useRef(false);
  const again = useRef(false);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const flush = useCallback(async () => {
    if (!scope || !online) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      do {
        again.current = false;
        const result = await flushHours(scope, (entry) => setMyTaskHours(entry.taskId, { date: entry.date, hours: entry.hours }));
        for (const drop of result.dropped) toast({ title: `Hours not saved: ${drop.message}` });
        if (result.sent) void refreshRef.current();
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }, [scope, online]);

  useEffect(() => {
    void flush();
    const timer = window.setInterval(() => void flush(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [flush]);

  const record = useCallback((entry: HoursEntry) => {
    if (!scope) return;
    queueHours(scope, entry);
    void flush();
  }, [scope, flush]);

  return { record };
}
