import { ALWAYS_ON, START_LAYERS } from './farm-map-style';
import { isPlanting, SHOWN_LAYERS, type ShownKey } from './shown-layers';

/** Which layers are ticked, and which groups are switched off as a whole. Ticks stay when a group goes off. */
export type LayerChoice = { layers: Partial<Record<ShownKey, boolean>>; groupsOff: Record<string, boolean> };

export const NOTHING_CHOSEN: LayerChoice = { layers: {}, groupsOff: {} };
const KEPT_KEY = 'farm-map-choice';

const groupOf = (key: ShownKey): string => SHOWN_LAYERS.find((layer) => layer.key === key)?.group ?? '';
const inGroup = (group: string, available: Set<string>): ShownKey[] =>
  SHOWN_LAYERS.filter((layer) => layer.group === group && layer.key !== ALWAYS_ON && available.has(layer.key)).map((layer) => layer.key);

export const layerIsTicked = (choice: LayerChoice, key: ShownKey): boolean => key === ALWAYS_ON || (choice.layers[key] ?? START_LAYERS.includes(key));

export function joinChoice(first: LayerChoice, second: LayerChoice): LayerChoice {
  return { layers: { ...first.layers, ...second.layers }, groupsOff: { ...first.groupsOff, ...second.groupsOff } };
}

/** What a map opens with: the last choice, plus the layers its job needs. */
export function openingChoice(kept: LayerChoice, jobLayers: ShownKey[]): LayerChoice {
  const layers = { ...kept.layers };
  const groupsOff = { ...kept.groupsOff };
  for (const group of new Set(jobLayers.map(groupOf))) {
    if (!groupsOff[group]) continue;
    // The group was left off: it comes on for this job, with the job's layers only.
    groupsOff[group] = false;
    for (const layer of SHOWN_LAYERS) if (layer.group === group) layers[layer.key] = false;
  }
  // Work in one planting year opens with that year, not with every year that was ticked before.
  if (jobLayers.some(isPlanting)) for (const { key } of SHOWN_LAYERS) if (isPlanting(key)) layers[key] = false;
  for (const key of jobLayers) layers[key] = true;
  return { layers, groupsOff };
}

export function shownLayers(choice: LayerChoice): Set<string> {
  return new Set<string>(SHOWN_LAYERS.map((layer) => layer.key).filter((key) => key === ALWAYS_ON || (layerIsTicked(choice, key) && !choice.groupsOff[groupOf(key)])));
}

export function groupIsOn(choice: LayerChoice, group: string, available: Set<string>): boolean {
  return !choice.groupsOff[group] && inGroup(group, available).some((key) => layerIsTicked(choice, key));
}

/** The change one tick makes. Ticking a layer in a group that is off switches the group on. */
export function tickLayer(choice: LayerChoice, key: ShownKey): LayerChoice {
  const ticked = !layerIsTicked(choice, key);
  return { layers: { [key]: ticked }, groupsOff: ticked ? { [groupOf(key)]: false } : {} };
}

/** The change a group's switch makes: off keeps the ticks, on brings them back, or ticks all when there are none. */
export function switchGroup(choice: LayerChoice, group: string, available: Set<string>): LayerChoice {
  if (groupIsOn(choice, group, available)) return { layers: {}, groupsOff: { [group]: true } };
  const keys = inGroup(group, available);
  const none = !keys.some((key) => layerIsTicked(choice, key));
  return { layers: none ? Object.fromEntries(keys.map((key) => [key, true])) : {}, groupsOff: { [group]: false } };
}

const isRecord = (value: unknown): value is Record<string, boolean> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The last choice made on this phone or computer. */
export function keptChoice(): LayerChoice {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT_KEY) ?? 'null') as Partial<LayerChoice> | null;
    return kept && isRecord(kept.layers) && isRecord(kept.groupsOff) ? { layers: kept.layers, groupsOff: kept.groupsOff } : NOTHING_CHOSEN;
  } catch {
    return NOTHING_CHOSEN;
  }
}

export function keepChoice(change: LayerChoice): void {
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify(joinChoice(keptChoice(), change)));
  } catch {
    // Storage blocked: the choice lasts until the map closes.
  }
}
