import { MAP_LAYERS, type JobMapView, type MapFeature, type MapFeatureInfo, type MapLayerKey } from '@workspace/planner-rules';

/** Planting and the wetland plan are one layer each in the map file, and one layer per year on the map. */
type YearlyKey = 'planting' | 'wetland';
export type PlantingKey = `planting-${number}`;
export type ShownKey = Exclude<MapLayerKey, YearlyKey> | `${YearlyKey}-${number}`;
export type ShownLayer = { key: ShownKey; label: string; group: string; start: boolean };

const YEARLY: Record<YearlyKey, { label: (year: number) => string; noYear: string }> = {
  planting: { label: (year) => `Planting ${year}`, noYear: 'Planting, year not set' },
  wetland: { label: (year) => `Dams and wetlands to build ${year}`, noYear: 'Dams and wetlands, no year yet' },
};
const FIRST_YEAR = 2024;
const YEARS = Array.from({ length: 13 }, (_, i) => FIRST_YEAR + i);
const isYearly = (key: string): key is YearlyKey => key in YEARLY;
/** Shapes without a year, or with one far off, are under 0. */
const yearKey = (key: YearlyKey, year?: number): ShownKey => `${key}-${year !== undefined && YEARS.includes(year) ? year : 0}`;
export const isPlanting = (key: string): key is PlantingKey => key.startsWith('planting-');
export const fileKey = (key: ShownKey): MapLayerKey => key.replace(/-\d+$/, '') as MapLayerKey;

/** The layers to choose from, in the order they are drawn. */
export const SHOWN_LAYERS: ShownLayer[] = MAP_LAYERS.flatMap((layer): ShownLayer[] => {
  const { key, group } = layer;
  if (!isYearly(key)) return [{ ...layer, key }];
  return [...YEARS.map((year) => ({ key: yearKey(key, year), label: YEARLY[key].label(year), group, start: false })), { key: yearKey(key), label: YEARLY[key].noYear, group, start: false }];
});

/** The shapes of every layer that has some. */
export function shownShapes(layers: Record<string, unknown[]>): Record<string, MapFeature[]> {
  const shapes: Record<string, MapFeature[]> = {};
  for (const [key, features] of Object.entries(layers) as Array<[string, MapFeature[]]>) {
    if (!isYearly(key)) { if (features.length) shapes[key] = features; continue; }
    for (const feature of features) (shapes[yearKey(key, feature.properties.year)] ??= []).push(feature);
  }
  return shapes;
}

/** The first year there is something to build. */
export const nextToBuild = (has: (key: string) => boolean): ShownKey[] => [...YEARS, undefined].map((year) => yearKey('wetland', year)).filter(has).slice(0, 1);

/** The layers a job opens with: for planting work the year it is about, or each year with plants like that. */
export function jobLayers(view: JobMapView, shapes: Record<string, MapFeature[]>): ShownKey[] {
  return view.layers.flatMap((key): ShownKey[] => {
    if (key === 'wetland') return nextToBuild((shown) => Boolean(shapes[shown]));
    if (key !== 'planting') return [key];
    const { year, status } = view.planting ?? {};
    if (year !== undefined) return YEARS.includes(year) && shapes[yearKey(key, year)] ? [yearKey(key, year)] : [];
    return SHOWN_LAYERS.map((layer) => layer.key).filter((shown) => isPlanting(shown) && shapes[shown]?.some((feature) => !status || feature.properties.status === status));
  });
}

/** Plant types with their colours, from the wettest ground to the driest. */
export const PLANT_COLORS: Record<string, string> = {
  Aquatic: '#2b6cb0', Wetland: '#14a3a8', Riparian: '#3a9a3a', Dryland: '#d9822b', Tagasaste: '#e3c51c', Silvopasture: '#8e5bb5',
};
export const OTHER_PLANTS = '#6b7f73';

export function plantingLegend(shapes: Record<string, MapFeature[]>): { notes: Partial<Record<ShownKey, string>>; kinds: string[] } {
  const notes: Partial<Record<ShownKey, string>> = {};
  const kinds = new Set<string>();
  for (const { key } of SHOWN_LAYERS) {
    if (!isPlanting(key) || !shapes[key]) continue;
    const planned = shapes[key].filter((feature) => feature.properties.status === 'Planned').length;
    notes[key] = planned === 0 ? 'planted' : planned === shapes[key].length ? 'to plant' : 'partly planted';
    for (const feature of shapes[key]) if (feature.properties.kind) kinds.add(feature.properties.kind);
  }
  return { notes, kinds: Object.keys(PLANT_COLORS).filter((kind) => kinds.has(kind)) };
}

export type CardInfo = { title: string; /** For a job: the number on its marker. */ number?: number; /** The name on its button, when several shapes share a spot. */ short?: string; kind: string; rows: Array<[label: string, value: string]>; /** The farm place to look up work for. */ place: string };

const ONE: Partial<Record<ShownKey, string>> = {
  paddocks: 'Paddock', orchards: 'Orchard block', gullies: 'Gully', wet: 'Wet ground', biogro: 'BioGro zone', weeds: 'Weeds', culverts: 'Culvert', tracks: 'Farm track', buildings: 'Building',
  pipes: 'Water pipe', troughs: 'Trough', tanks: 'Tank', pumps: 'Pump', valves: 'Valve or connector', fences: 'Fence', 'fence-work': 'Fence work', gates: 'Gate', connections: 'Stock route',
  ponds: 'Pond', streams: 'Stream', floods: 'Water after heavy rain', power: 'Power line', digger: 'Digger job',
};
const WITH_WORK = ['paddocks', 'orchards', 'gullies', 'ponds'];
/** Layers with more than one sort of thing say which it is. */
const OWN_KIND = ['ponds', 'streams'];

/** What a tap on a shape shows. Maps loaded before the card existed have no lines, so those get the year and size. */
export function cardOf(key: ShownKey, info: MapFeatureInfo): CardInfo {
  const planting = isPlanting(key);
  const kind = planting ? `Planting ${info.year ?? ''}`.trim() : fileKey(key) === 'wetland' ? `To build ${info.year ?? ''}`.trim() : (OWN_KIND.includes(key) && info.kind) || (ONE[key] ?? SHOWN_LAYERS.find((layer) => layer.key === key)?.label ?? '');
  const basics: CardInfo['rows'] = [];
  if (planting && info.year) basics.push([info.status === 'Planned' ? 'To plant' : 'Planted', String(info.year)]);
  if (info.ha) basics.push(['Size', `${info.ha} ha`]);
  const short = planting && info.name && info.kind ? { short: `${info.name}, ${info.kind.toLowerCase()}` } : {};
  return { title: info.name || kind, ...short, kind: info.name ? kind : '', rows: info.details?.length ? info.details : basics, place: planting || WITH_WORK.includes(key) ? info.name ?? '' : '' };
}
