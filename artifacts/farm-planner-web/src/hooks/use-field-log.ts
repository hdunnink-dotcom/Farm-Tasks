import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addPlantMark, addTrapCheck, getPlantingPlan, listPlantings, listTraps, removePlantMark, removeTrap, removeTrapCheck, saveTrap, setReleaseRound,
  type PlantingPlanAnswer, type PlantMarkInput, type Plantings, type TrapCheckInput, type TrapInput, type TrapList,
} from '@workspace/api-client-react';
import { FIRST_ROUND } from '@workspace/planner-rules';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { dropField, flushField, pendingField, plantingsNow, queueCheck, queueMark, queueTrap, trapsNow, type FieldApi } from '@/lib/field-outbox';

const RETRY_MS = 60_000;
const CHANGED = 'farm-field-changed';
/** Same keys the generated client uses. */
const PLANTINGS_KEY = ['/api/plantings'] as const;
const TRAPS_KEY = ['/api/traps'] as const;
const NO_PLANTINGS: Plantings = { releaseFrom: FIRST_ROUND, marks: [] };
const NO_TRAPS: TrapList = { traps: [] };

const KEPT = 'farm-field:';
/** Where the traps are is for members only, so it goes when someone signs out on this phone. What still has to be sent stays. */
export function forgetFieldLog(): void {
  try {
    Object.keys(localStorage).filter((key) => key.startsWith(KEPT)).forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Keeps the status, so the outbox knows a refusal from no signal. */
async function told<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (cause) {
    throw Object.assign(new Error(serverMessage(cause, 'That was not saved. Try again with signal.')), { status: (cause as { status?: number } | null)?.status });
  }
}
export const fieldApi: FieldApi = {
  mark: (id, input) => told(addPlantMark(id, input)), check: (id, input) => told(addTrapCheck(id, input)), trap: (id, input) => told(saveTrap(id, input)),
};

const sending = new Map<string, Promise<unknown>>();

/** The last answer this phone had, so the map opens in a gully without signal. */
function useKept<T extends object>(key: readonly string[], scope: string, load: () => Promise<T>) {
  const store = `${KEPT}${key[0]}:${scope}`;
  return useQuery({
    queryKey: [...key, scope],
    queryFn: async () => {
      const result = await load();
      try { localStorage.setItem(store, JSON.stringify(result)); } catch { /* It just isn't kept for later. */ }
      return result;
    },
    initialData: (): T | undefined => {
      try { return (JSON.parse(localStorage.getItem(store) ?? 'null') as T | null) ?? undefined; } catch { return undefined; }
    },
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
  });
}

/** The planting plan sheet: which plants go where, and what it has per area. */
export const usePlantingPlan = (scope: string) => useKept<PlantingPlanAnswer>(['/api/plantings/plan'], scope, getPlantingPlan);

/** Sends what waits on the phone, and runs the changes that need signal. */
function useSending(scope: string) {
  const queryClient = useQueryClient();
  const [, redraw] = useState(0);
  const refresh = useCallback(() => Promise.all([PLANTINGS_KEY, TRAPS_KEY].map((queryKey) => queryClient.invalidateQueries({ queryKey }))), [queryClient]);

  const send = useCallback(async () => {
    await sending.get(scope);
    if (sending.has(scope) || !pendingField(scope).length) return;
    const run = flushField(scope, fieldApi)
      .then(async ({ sent, dropped }) => {
        dropped.forEach(({ message }) => toast({ title: `Not saved: ${message}`, variant: 'destructive' }));
        if (sent || dropped.length) await refresh();
      })
      .finally(() => { sending.delete(scope); window.dispatchEvent(new Event(CHANGED)); });
    sending.set(scope, run);
    await run;
  }, [scope, refresh]);

  useEffect(() => {
    void send();
    const changed = () => redraw((count) => count + 1);
    const timer = window.setInterval(() => void send(), RETRY_MS);
    window.addEventListener('online', send);
    window.addEventListener(CHANGED, changed);
    return () => { window.clearInterval(timer); window.removeEventListener('online', send); window.removeEventListener(CHANGED, changed); };
  }, [send]);

  const queued = useCallback(() => { window.dispatchEvent(new Event(CHANGED)); void send(); }, [send]);
  /** True when it worked. Says so when it did not. */
  const online = useCallback(async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await told(work());
      await refresh();
      return true;
    } catch (cause) {
      toast({ title: (cause as Error).message, variant: 'destructive' });
      return false;
    }
  }, [refresh]);
  /** Forgets it when it still waits on the phone, else asks the server. */
  const takeOff = useCallback(async (id: string, work: () => Promise<unknown>): Promise<boolean> => {
    await sending.get(scope);
    if (dropField(scope, id)) { window.dispatchEvent(new Event(CHANGED)); return true; }
    return online(work);
  }, [scope, online]);
  return { queued, online, takeOff };
}

/** What is released and planted, and ticking it off, with or without signal. */
export function usePlantings(scope: string, myName: string) {
  const query = useKept<Plantings>(PLANTINGS_KEY, scope, () => listPlantings());
  const { queued, online, takeOff } = useSending(scope);
  const waiting = pendingField(scope);
  const waitingKey = JSON.stringify(waiting);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- waitingKey stands for what waits
  const plantings = useMemo(() => plantingsNow(query.data ?? NO_PLANTINGS, waiting, { id: scope, name: myName }), [query.data, waitingKey, scope, myName]);
  return {
    plantings, failed: query.isError && !query.data,
    mark: (input: PlantMarkInput, title: string) => { queueMark(scope, crypto.randomUUID(), input, title); queued(); },
    unmark: (id: string) => takeOff(id, () => removePlantMark(id)),
    /** Needs signal. */
    startRound: (from: string) => online(() => setReleaseRound({ from })),
    isWaiting: (id: string) => waiting.some(({ taskId }) => taskId === id),
  };
}

/** The traps with their checks, and logging them, with or without signal. */
export function useTraps(scope: string, myName: string) {
  const query = useKept<TrapList>(TRAPS_KEY, scope, () => listTraps());
  const { queued, online, takeOff } = useSending(scope);
  const waiting = pendingField(scope);
  const waitingKey = JSON.stringify(waiting);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- waitingKey stands for what waits
  const traps = useMemo(() => trapsNow((query.data ?? NO_TRAPS).traps, waiting, { id: scope, name: myName }), [query.data, waitingKey, scope, myName]);
  return {
    traps, failed: query.isError && !query.data,
    check: (input: TrapCheckInput, title: string) => { queueCheck(scope, crypto.randomUUID(), input, title); queued(); },
    uncheck: (id: string) => takeOff(id, () => removeTrapCheck(id)),
    save: (id: string, input: TrapInput) => { queueTrap(scope, id, input); queued(); },
    /** Needs signal. */
    takeAway: (id: string) => online(() => removeTrap(id)),
    isWaiting: (id: string) => waiting.some(({ taskId }) => taskId === id),
  };
}
