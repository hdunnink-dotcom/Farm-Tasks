import type { FarmTask, MixItem, Place, SprayBlockInfo, SprayRecordBlock, SprayRecordProduct } from '@workspace/api-client-react';
import { formatAmount, scaleAmount, type SprayUnit } from '@workspace/planner-rules';
import { hasPendingRecord } from './spray-outbox';

/** A done spray job that has no BioGro record yet, on the server or waiting on this phone. */
export function needsSprayRecord(task: FarmTask, scope: string): boolean {
  return task.done && !task.skippedReason && (task.mix?.length ?? 0) > 0 && !(task.sprayRecordCount ?? 0) && !hasPendingRecord(scope, task.id);
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** Litres split evenly over the blocks, to a tenth of a litre; the last block takes what is left. */
export function splitLitres(litres: number, count: number): number[] {
  if (count <= 0) return [];
  const share = tenth(litres / count);
  return Array.from({ length: count }, (_, index) => index === count - 1 ? tenth(litres - share * (count - 1)) : share);
}

/** One block for each of the job's places, or the job's location when it has none. */
/** The longest block name a record takes. */
const BLOCK_NAME_MAX = 120;

export function startingBlocks(task: Pick<FarmTask, 'placeIds' | 'location' | 'task'>, places: Place[], info: SprayBlockInfo[], litres: number): SprayRecordBlock[] {
  const ids = task.placeIds ?? [];
  if (!ids.length) return [{ placeId: '', name: (task.location?.trim() || task.task).slice(0, BLOCK_NAME_MAX), litres, crop: '', areaHa: null }];
  const shares = splitLitres(litres, ids.length);
  return ids.map((placeId, index) => {
    const saved = info.find((block) => block.placeId === placeId);
    return {
      placeId,
      name: (places.find((place) => place.id === placeId)?.name ?? 'Unknown place').slice(0, BLOCK_NAME_MAX),
      litres: shares[index],
      crop: saved?.crop ?? '',
      areaHa: saved?.areaHa ?? null,
    };
  });
}

export function recordProducts(items: MixItem[]): SprayRecordProduct[] {
  return items.map((item) => ({ productId: item.productId, name: item.name, amount: item.amount, unit: item.unit, batch: '' }));
}

/** How much of a product went on for these litres, e.g. "22.5 g". */
export function productTotal(rate: { amount: number; unit: SprayUnit }, litres: number): string {
  return formatAmount(scaleAmount(rate.amount, rate.unit, litres));
}
