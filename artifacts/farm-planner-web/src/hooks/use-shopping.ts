import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addShopping, changeShopping, listShopping, markShopping, type ShoppingChange, type ShoppingInput, type ShoppingItem, type ShoppingList, type ShoppingMarkStatus } from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { STOCK_QUERY_KEY } from '@/hooks/use-stock';
import { toast } from '@/hooks/use-toast';
import { flushShopping, listNow, pendingShopping, queueAdd, queueMark, type ShoppingApi } from '@/lib/shopping-outbox';

const RETRY_MS = 60_000;
const CHANGED = 'farm-shopping-changed';
const EMPTY: ShoppingList = { items: [], shops: [], canShop: false };
/** Same key the generated client uses for GET /shopping. */
export const SHOPPING_QUERY_KEY = ['/api/shopping'] as const;
const storeKey = (scope: string) => `farm-shopping:${scope}`;

/** The list this phone loaded last, so it opens in the shop without signal. */
function kept(scope: string | null): ShoppingList | undefined {
  try {
    const stored = JSON.parse((scope && localStorage.getItem(storeKey(scope))) || 'null') as ShoppingList | null;
    return Array.isArray(stored?.items) ? stored : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps the status, so the outbox knows a refusal from no signal. */
async function told<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (cause) {
    throw Object.assign(new Error(serverMessage(cause, 'The shopping list was not saved.')), { status: (cause as { status?: number } | null)?.status });
  }
}
export const shoppingApi: ShoppingApi = { add: (input) => told(addShopping(input)), mark: (id, mark) => told(markShopping(id, mark)) };

const sending = new Map<string, Promise<unknown>>();

/** The shopping list, and adding to it and ticking things off, with or without signal. */
export function useShopping(scope: string | null, myName = 'You') {
  const queryClient = useQueryClient();
  const [, redraw] = useState(0);
  const query = useQuery({
    queryKey: [...SHOPPING_QUERY_KEY, scope],
    enabled: Boolean(scope),
    queryFn: async () => {
      const result = await listShopping();
      try { localStorage.setItem(storeKey(scope!), JSON.stringify(result)); } catch { /* It just isn't kept for later. */ }
      return result;
    },
    initialData: () => kept(scope),
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
  });

  const send = useCallback(async () => {
    if (!scope) return;
    await sending.get(scope);
    if (sending.has(scope) || !pendingShopping(scope).length) return;
    const run = flushShopping(scope, shoppingApi)
      .then(async ({ sent, dropped }) => {
        dropped.forEach(({ message }) => toast({ title: `Shopping not saved: ${message}`, variant: 'destructive' }));
        if (sent || dropped.length) await Promise.all([SHOPPING_QUERY_KEY, STOCK_QUERY_KEY].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      })
      .finally(() => { sending.delete(scope); window.dispatchEvent(new Event(CHANGED)); });
    sending.set(scope, run);
    await run;
  }, [scope, queryClient]);

  useEffect(() => {
    void send();
    const changed = () => redraw((count) => count + 1);
    const timer = window.setInterval(() => void send(), RETRY_MS);
    window.addEventListener('online', send);
    window.addEventListener(CHANGED, changed);
    return () => { window.clearInterval(timer); window.removeEventListener('online', send); window.removeEventListener(CHANGED, changed); };
  }, [send]);

  const queued = useCallback(() => { window.dispatchEvent(new Event(CHANGED)); void send(); }, [send]);
  const add = useCallback((input: Omit<ShoppingInput, 'id'>, jobName = '') => {
    if (!scope) return;
    queueAdd(scope, { ...input, id: crypto.randomUUID() }, jobName);
    queued();
  }, [scope, queued]);
  const mark = useCallback((item: ShoppingItem, status: ShoppingMarkStatus, stockAmount: number | null = null) => {
    if (!scope) return;
    queueMark(scope, item, status, stockAmount);
    queued();
  }, [scope, queued]);
  /** Needs signal. */
  const change = useCallback(async (id: string, values: ShoppingChange) => {
    await told(changeShopping(id, values));
    await queryClient.invalidateQueries({ queryKey: SHOPPING_QUERY_KEY });
  }, [queryClient]);

  const waiting = scope ? pendingShopping(scope) : [];
  return {
    list: listNow(query.data ?? EMPTY, waiting, myName), loaded: Boolean(query.data), failed: query.isError && !query.data,
    add, mark, change, isWaiting: (id: string) => waiting.some((entry) => entry.taskId === id),
  };
}
