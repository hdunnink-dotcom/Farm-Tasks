import { useCallback, useEffect, useRef } from 'react';
import { saveSprayRecord, type SprayRecordInput } from '@workspace/api-client-react';
import { toast } from '@/hooks/use-toast';
import { flushSprayRecords, queueSprayRecord } from '@/lib/spray-outbox';

const RETRY_MS = 60_000;

/** Keeps BioGro records in the phone's outbox and sends them whenever there is signal. */
export function useSprayRecords(scope: string | null, online: boolean, refresh: () => unknown) {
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
        const result = await flushSprayRecords(scope, (id, input) => saveSprayRecord(id, input));
        for (const drop of result.dropped) toast({ title: `BioGro record not saved: ${drop.message}` });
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

  const record = useCallback((input: SprayRecordInput) => {
    if (!scope) return;
    queueSprayRecord(scope, input);
    void flush();
  }, [scope, flush]);

  return { record };
}
