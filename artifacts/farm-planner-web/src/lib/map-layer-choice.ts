import { ALWAYS_ON, START_LAYERS } from './farm-map-style';
import { isPlanting, nextToBuild, SHOWN_LAYERS, type ShownKey } from './shown-layers';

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

/** One tap for what a sort of work needs. All other layers go off. */
const VIEWS: Record<string, string[]> = {
  Everyday: START_LAYERS,
  'Streams and wetlands': ['gullies', 'ponds', 'streams', 'wet', 'wetland'],
  'Water supply': ['paddocks', 'buildings', 'tracks', 'ponds', 'pipes', 'troughs', 'tanks', 'pumps', 'valves'],
  'Digger day': ['gullies', 'tracks', 'ponds', 'streams', 'wetland', 'culverts', 'digger', 'pipes', 'power'],
  Fencing: ['paddocks', 'tracks', 'fences', 'fence-work', 'gates', 'connections', 'yards'],
};
export const QUICK_VIEWS = Object.keys(VIEWS);

/** The change a quick view makes. Of the wetland plan it shows the first year only. */
export function quickView(name: string, available: Set<string>): LayerChoice {
  const wanted = new Set([ALWAYS_ON, ...(VIEWS[name] ?? []).flatMap((key) => (key === 'wetland' ? nextToBuild((shown) => available.has(shown)) : [key]))]);
  return {
    layers: Object.fromEntries(SHOWN_LAYERS.map(({ key }) => [key, wanted.has(key)])),
    groupsOff: Object.fromEntries(SHOWN_LAYERS.map(({ group }) => [group, false])),
  };
}

/** The quick view the map shows now, or nothing when it was changed by hand. */
export function openQuickView(choice: LayerChoice, available: Set<string>): string {
  const now = shownLayers(choice);
  return QUICK_VIEWS.find((name) => { const view = shownLayers(quickView(name, available)); return [...available].every((key) => now.has(key) === view.has(key)); }) ?? '';
}

/** The groups had other names and other layers until January 2027. What was off then stays off. */
function withNewGroups({ layers, groupsOff }: LayerChoice): LayerChoice {
  const off = (group: string, keys: ShownKey[]) => (groupsOff[group] ? Object.fromEntries(keys.map((key) => [key, false])) : {});
  return {
    layers: { ...layers, ...off('Farm', ['wet']), ...off('Fences and stock', ['fence-work']), ...off('Gullies', ['gullies', 'weeds', 'culverts']), ...off('Planting', SHOWN_LAYERS.map(({ key }) => key).filter(isPlanting)) },
    groupsOff: {
      ...(groupsOff.Farm ? { Farm: true } : {}), ...(groupsOff['Fences and stock'] ? { 'Fences and stock': true } : {}), ...(groupsOff.Water ? { 'Water supply and services': true } : {}),
    },
  };
}

const isRecord = (value: unknown): value is Record<string, boolean> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The last choice made on this phone or computer. */
export function keptChoice(): LayerChoice {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT_KEY) ?? 'null') as (Partial<LayerChoice> & { sixGroups?: boolean }) | null;
    if (!kept || !isRecord(kept.layers) || !isRecord(kept.groupsOff)) return NOTHING_CHOSEN;
    const choice = { layers: kept.layers, groupsOff: kept.groupsOff };
    return kept.sixGroups ? choice : withNewGroups(choice);
  } catch {
    return NOTHING_CHOSEN;
  }
}

export function keepChoice(change: LayerChoice): void {
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify({ ...joinChoice(keptChoice(), change), sixGroups: true }));
  } catch {
    // Storage blocked: the choice lasts until the map closes.
  }
}
