import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getListTickListsQueryKey, listTickLists, setTick, type TickList } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { flushTicks, listToday, pendingTicks, queueTick } from '@/lib/ticks-outbox';

const RETRY_MS = 60_000;
type Lists = { lists: TickList[] };
const storeKey = (scope: string) => `farm-tick-lists:${scope}`;

/** The lists this phone loaded last, so they open without signal. */
function kept(scope: string | null): Lists | undefined {
  try {
    const stored = JSON.parse((scope && localStorage.getItem(storeKey(scope))) || 'null') as Lists | null;
    return Array.isArray(stored?.lists) ? stored : undefined;
  } catch {
    return undefined;
  }
}

const statusOf = (cause: unknown) => (cause as { status?: number } | null)?.status;
let sending: Promise<unknown> | null = null;

/** The weekly and monthly lists as they stand today, and ticking them, with or without signal. */
export function useTickLists(scope: string | null, myName: string, today: string) {
  const queryClient = useQueryClient();
  const [, redraw] = useState(0);
  const query = useQuery({
    queryKey: [...getListTickListsQueryKey(), scope],
    enabled: Boolean(scope),
    queryFn: async () => {
      const result = await listTickLists();
      try { localStorage.setItem(storeKey(scope!), JSON.stringify(result)); } catch { /* It just isn't kept for later. */ }
      return result;
    },
    initialData: () => kept(scope),
    initialDataUpdatedAt: 0,
  });

  const send = useCallback(async () => {
    if (!scope || !pendingTicks(scope).length) return;
    if (sending) await sending;
    sending = flushTicks(scope, async ({ listId, taskId, period, done, queuedAt }) => {
      try {
        await setTick(listId, taskId, { period, done, at: new Date(queuedAt).toISOString() });
      } catch (cause) {
        // The line was taken off the list since, so there is nothing left to tick.
        if (statusOf(cause) === 410) return;
        throw Object.assign(new Error(serverMessage(cause, 'The tick was not saved.')), { status: statusOf(cause) });
      }
      queryClient.setQueryData<Lists>([...getListTickListsQueryKey(), scope], (old) => old && { lists: old.lists.map((list) => list.id !== listId || list.period !== period ? list : {
        ...list, lines: list.lines.map((line) => line.id !== taskId ? line : done ? { ...line, tickedBy: line.tickedBy ?? myName, tickedAt: line.tickedAt ?? new Date(queuedAt).toISOString() } : { ...line, tickedBy: null, tickedAt: null }),
      }) });
    }).then(({ dropped }) => dropped.forEach(({ message }) => toast({ title: `Tick not saved: ${message}`, variant: 'destructive' })));
    try { await sending; } finally { sending = null; }
    redraw((count) => count + 1);
    await queryClient.invalidateQueries({ queryKey: getListTickListsQueryKey() });
  }, [scope, myName, queryClient]);

  useEffect(() => {
    void send();
    const timer = window.setInterval(() => void send(), RETRY_MS);
    window.addEventListener('online', send);
    return () => { window.clearInterval(timer); window.removeEventListener('online', send); };
  }, [send]);

  const waiting = scope ? pendingTicks(scope) : [];
  const lists = (query.data?.lists ?? []).map((list) => listToday(list, today, waiting, myName));
  const tick = useCallback((list: TickList, line: TickList['lines'][number], done: boolean) => {
    if (!scope) return;
    queueTick(scope, { taskId: line.id, listId: list.id, period: list.period, done, title: `${list.name}: ${line.text}` });
    redraw((count) => count + 1);
    void send();
  }, [scope, send]);
  return { lists, tick, isWaiting: (listId: string, lineId: string) => waiting.some((entry) => entry.listId === listId && entry.taskId === lineId) };
}
