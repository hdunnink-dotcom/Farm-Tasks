import type { MixItem } from '@workspace/api-client-react';

/** Where a spray job is up to on this phone: tank size, tanks done, ticks in this tank, extra products. */
export type SprayProgress = { tankLitres: number; tanks: number; ticked: string[]; extras: MixItem[]; checked: boolean };

const key = (taskId: string) => `spray-progress:${taskId}`;
const fresh = (): SprayProgress => ({ tankLitres: 100, tanks: 0, ticked: [], extras: [], checked: false });

export function readSprayProgress(taskId: string): SprayProgress {
  try {
    const kept = JSON.parse(localStorage.getItem(key(taskId)) ?? 'null') as Partial<SprayProgress> | null;
    if (!kept || typeof kept !== 'object') return fresh();
    return {
      tankLitres: typeof kept.tankLitres === 'number' && kept.tankLitres > 0 ? kept.tankLitres : 100,
      tanks: typeof kept.tanks === 'number' && kept.tanks >= 0 ? kept.tanks : 0,
      ticked: Array.isArray(kept.ticked) ? kept.ticked.filter((id) => typeof id === 'string') : [],
      extras: Array.isArray(kept.extras) ? kept.extras : [],
      checked: kept.checked === true,
    };
  } catch {
    return fresh();
  }
}

export function saveSprayProgress(taskId: string, progress: SprayProgress): void {
  try {
    localStorage.setItem(key(taskId), JSON.stringify(progress));
  } catch {
    // Storage full or blocked: the ticks still work until the page closes.
  }
}

export function clearSprayProgress(taskId: string): void {
  try {
    localStorage.removeItem(key(taskId));
  } catch {
    // Nothing kept to clear.
  }
}

/** Counts this tank and clears the ticks for the next one. */
export function nextTank(progress: SprayProgress): SprayProgress {
  return { ...progress, tanks: progress.tanks + 1, ticked: [] };
}

/** Tanks mixed so far, counting a tank that has been started. */
export function tanksMixed(progress: SprayProgress): number {
  return progress.tanks + (progress.ticked.length ? 1 : 0);
}
