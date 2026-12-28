import { MAP_LAYERS, type JobMapView, type MapFeature, type MapFeatureInfo, type MapLayerKey } from '@workspace/planner-rules';

/** Planting is one layer in the map file, and one layer per planting year on the map. */
export type PlantingKey = `planting-${number}`;
export type ShownKey = Exclude<MapLayerKey, 'planting'> | PlantingKey;
export type ShownLayer = { key: ShownKey; label: string; group: string; start: boolean };

const FIRST_YEAR = 2024;
const YEARS = Array.from({ length: 13 }, (_, i) => FIRST_YEAR + i);
/** Zones without a year, or with one far off. */
const NO_YEAR: PlantingKey = 'planting-0';
const plantingKey = (year?: number): PlantingKey => (year !== undefined && YEARS.includes(year) ? `planting-${year}` : NO_YEAR);
export const isPlanting = (key: string): key is PlantingKey => key.startsWith('planting-');

/** The layers to choose from, in the order they are drawn. */
export const SHOWN_LAYERS: ShownLayer[] = MAP_LAYERS.flatMap((layer): ShownLayer[] => (layer.key === 'planting'
  ? [...YEARS.map((year): ShownLayer => ({ key: plantingKey(year), label: String(year), group: 'Planting', start: false })), { key: NO_YEAR, label: 'Year not set', group: 'Planting', start: false }]
  : [layer]));

/** The shapes of every layer that has some. */
export function shownShapes(layers: Record<string, unknown[]>): Record<string, MapFeature[]> {
  const shapes: Record<string, MapFeature[]> = {};
  for (const [key, features] of Object.entries(layers) as Array<[string, MapFeature[]]>) {
    if (key !== 'planting') { if (features.length) shapes[key] = features; continue; }
    for (const feature of features) (shapes[plantingKey(feature.properties.year)] ??= []).push(feature);
  }
  return shapes;
}

/** The layers a job opens with: for planting work the year it is about, or each year with plants like that. */
export function jobLayers(view: JobMapView, shapes: Record<string, MapFeature[]>): ShownKey[] {
  return view.layers.flatMap((key): ShownKey[] => {
    if (key !== 'planting') return [key];
    const { year, status } = view.planting ?? {};
    if (year !== undefined) return shapes[plantingKey(year)] && plantingKey(year) !== NO_YEAR ? [plantingKey(year)] : [];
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
};
const WITH_WORK = ['paddocks', 'orchards', 'gullies'];

/** What a tap on a shape shows. Maps loaded before the card existed have no lines, so those get the year and size. */
export function cardOf(key: ShownKey, info: MapFeatureInfo): CardInfo {
  const planting = isPlanting(key);
  const kind = planting ? `Planting ${info.year ?? ''}`.trim() : ONE[key] ?? SHOWN_LAYERS.find((layer) => layer.key === key)?.label ?? '';
  const basics: CardInfo['rows'] = [];
  if (planting && info.year) basics.push([info.status === 'Planned' ? 'To plant' : 'Planted', String(info.year)]);
  if (info.ha) basics.push(['Size', `${info.ha} ha`]);
  const short = planting && info.name && info.kind ? { short: `${info.name}, ${info.kind.toLowerCase()}` } : {};
  return { title: info.name || kind, ...short, kind: info.name ? kind : '', rows: info.details?.length ? info.details : basics, place: planting || WITH_WORK.includes(key) ? info.name ?? '' : '' };
}
