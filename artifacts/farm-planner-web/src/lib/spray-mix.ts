import type { FarmTask, MixItem, Place, SavedMix, SprayProduct, SpraySetup } from '@workspace/api-client-react';
import { defaultSprayRules, fitInMix, mixWarnings, type MixFit, type MixPart, type MixWarning, type SprayRule } from '@workspace/planner-rules';

/** Used before the phone has ever loaded the stock list: the farm rules still warn. */
export const EMPTY_SPRAY_SETUP: SpraySetup = { products: [], rules: defaultSprayRules(), recent: [], blocks: [] };

/** The stock product a mix line is for: by id, or else by the same name. */
export function productFor(item: MixItem, products: SprayProduct[]): SprayProduct | undefined {
  return products.find((product) => item.productId && product.id === item.productId)
    ?? products.find((product) => product.name.trim().toLowerCase() === item.name.trim().toLowerCase());
}

/**
 * The job's mix with the extra products added on this phone. Extras go in
 * before any product a "goes in last" rule names (Borozinc), so it stays last.
 */
export function orderedMix(mix: MixItem[], extras: MixItem[], products: SprayProduct[], rules: SprayRule[]): MixItem[] {
  if (!extras.length) return mix;
  const lastTags = rules.filter((rule) => rule.on && rule.kind === 'last').flatMap((rule) => rule.tagsA);
  const goesLast = (item: MixItem) => (productFor(item, products)?.tags ?? []).some((tag) => lastTags.includes(tag));
  const at = mix.findIndex(goesLast);
  return at < 0 ? [...mix, ...extras] : [...mix.slice(0, at), ...extras, ...mix.slice(at)];
}

/**
 * Warnings for this mix on the job's places today. A line Harnold typed that
 * is not in the stock list is taken as approved: he set the job.
 */
/** The job's places, in the order picked. */
export function jobPlaces(task: Pick<FarmTask, 'placeIds'>, places: Place[]): Place[] {
  return (task.placeIds ?? []).map((id) => places.find((place) => place.id === id)).filter((place): place is Place => Boolean(place));
}

export function warningsForMix(input: { items: MixItem[]; task: Pick<FarmTask, 'placeIds'>; places: Place[]; setup: SpraySetup; date: string }): MixWarning[] {
  const { items, task, places, setup, date } = input;
  return mixWarnings({
    items: items.map((item) => mixPart(item, setup.products)),
    places: jobPlaces(task, places).map((place) => ({ id: place.id, name: place.name, group: place.group })),
    date,
    recent: setup.recent,
    rules: setup.rules,
  });
}

/** A mix line as the rules see it. */
export function mixPart(item: MixItem, products: SprayProduct[]): MixPart {
  const product = productFor(item, products);
  return {
    name: item.name, tags: product?.tags ?? [], approved: product ? product.approved : true, productId: product?.id ?? (item.productId || undefined),
    phLow: product?.phLow ?? null, phHigh: product?.phHigh ?? null,
  };
}

/** Whether a stock product can go in with the lines already in the mix. */
export function productFit(product: SprayProduct, items: MixItem[], context: Omit<Parameters<typeof fitInMix>[0], 'candidate' | 'items'>, products: SprayProduct[]): MixFit {
  return fitInMix({
    ...context, candidate: mixPart({ id: '', productId: product.id, name: product.name, amount: 0, unit: product.unit }, products),
    items: items.filter((item) => item.name.trim()).map((item) => mixPart(item, products)),
  });
}

/** A new job's mix from a saved mix: the same lines with their own ids, linked to the mix. */
export function jobFromSavedMix(mix: SavedMix): { mixId: string; mix: MixItem[] } {
  return { mixId: mix.id, mix: mix.items.map((item, index) => ({ ...item, id: `mix-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}` })) };
}
