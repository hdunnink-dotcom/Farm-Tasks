import { plantingSeason } from "./plantings";

/**
 * The map layers the app knows, in the order they are drawn. The shapes come
 * from Atlas and live in the database only, never in this public repo.
 */
export const MAP_LAYERS = [
  { key: "boundary", label: "Farm boundary", group: "Farm", start: true },
  { key: "paddocks", label: "Paddocks", group: "Farm", start: true },
  { key: "orchards", label: "Orchard blocks", group: "Farm", start: true },
  { key: "gullies", label: "Gullies", group: "Gullies and planting", start: true },
  { key: "wet", label: "Wet ground", group: "Streams and ponds", start: false },
  { key: "biogro", label: "BioGro zones", group: "Farm", start: false },
  { key: "planting", label: "Planting", group: "Gullies and planting", start: false },
  { key: "weeds", label: "Weed, broom and gorse", group: "Work to do", start: false },
  { key: "wetland", label: "Dams and wetlands", group: "Streams and ponds", start: false },
  { key: "floods", label: "Water after heavy rain", group: "Streams and ponds", start: false },
  { key: "streams", label: "Streams", group: "Streams and ponds", start: true },
  { key: "ponds", label: "Ponds and dams", group: "Streams and ponds", start: true },
  { key: "tracks", label: "Farm tracks", group: "Farm", start: true },
  { key: "buildings", label: "Buildings", group: "Farm", start: true },
  { key: "pipes", label: "Water pipes", group: "Water supply and services", start: false },
  { key: "power", label: "Power line", group: "Water supply and services", start: false },
  { key: "troughs", label: "Troughs", group: "Water supply and services", start: false },
  { key: "tanks", label: "Tanks", group: "Water supply and services", start: false },
  { key: "pumps", label: "Pumps", group: "Water supply and services", start: false },
  { key: "valves", label: "Valves and connectors", group: "Water supply and services", start: false },
  { key: "fences", label: "Fences", group: "Fences and stock", start: false },
  { key: "fence-work", label: "Fence upgrades and repairs", group: "Work to do", start: false },
  { key: "gates", label: "Gates", group: "Fences and stock", start: false },
  { key: "connections", label: "Stock routes", group: "Fences and stock", start: false },
  { key: "yards", label: "Yards", group: "Fences and stock", start: false },
  { key: "culverts", label: "Culvert repairs", group: "Work to do", start: false },
  { key: "digger", label: "Digger jobs", group: "Work to do", start: false },
] as const;

/** The groups to choose layers from, in the order they show. */
export const MAP_GROUPS = ["Farm", "Gullies and planting", "Streams and ponds", "Water supply and services", "Fences and stock", "Work to do"] as const;

export type MapLayerKey = (typeof MAP_LAYERS)[number]["key"];
export const MAP_LAYER_KEYS: string[] = MAP_LAYERS.map((layer) => layer.key);

/** `kind` is the plant type of a planting zone. `details` are the lines on the card you get when you tap the shape. */
export type MapFeatureInfo = { name?: string; year?: number; status?: string; ha?: number; kind?: string; details?: Array<[label: string, value: string]> };
export type MapFeature = { type: "Feature"; geometry: { type: string; coordinates: unknown }; properties: MapFeatureInfo };
export type PlantingPick = { year?: number; status?: "Planted" | "Planned" };
export type JobMapView = { layers: MapLayerKey[]; planting?: PlantingPick };

const RULES: Array<{ words: RegExp; layers: MapLayerKey[]; planting?: "season" | "planted" }> = [
  { words: /\b(hand ?release|releas(e|ing)|weed(ing)? (around|in) (the )?(natives|plant))/, layers: ["planting", "gullies"], planting: "planted" },
  { words: /\b(blackberr(y|ies)|broom|gorse)\b/, layers: ["gullies", "weeds"] },
  { words: /\bculverts?\b/, layers: ["culverts", "digger", "gullies", "tracks"] },
  { words: /\b(water ?lines?|troughs?|leak\w*|pumps?|tanks?|valves?|pipes?|water system)\b/, layers: ["troughs", "tanks", "pumps", "valves", "pipes"] },
  { words: /\b(fenc(e|es|ing)|gates?|gateways?|electric)\b/, layers: ["fences", "fence-work", "gates"] },
  { words: /\b(natives|native planting|planting prep|prep for planting|natives prep)\b|\bplant(ing)? (trees|zones?|flax|sedges)/, layers: ["planting", "gullies"], planting: "season" },
  { words: /\b(digger|excavator)\b/, layers: ["digger", "culverts", "tracks", "ponds", "pipes", "power"] },
  { words: /\b(dams?|wetlands?)\b/, layers: ["ponds", "streams", "wetland", "gullies"] },
  { words: /\b(ponds?|streams?|creeks?)\b/, layers: ["ponds", "streams", "gullies"] },
  { words: /\b(power ?lines?|power cables?)\b/, layers: ["power", "buildings", "tracks"] },
  { words: /\b(orchards?|apples?|stonefruit|olives?|citrus|grapes?|feijoas?)\b/, layers: ["orchards", "biogro"] },
  { words: /\b(stock|steers?|cattle|cows?|sheep|graz\w+|muster\w*|next break)\b/, layers: ["gates", "connections", "troughs", "yards"] },
  { words: /\bgull(y|ies)\b/, layers: ["gullies"] },
];

/** The extra layers a job opens with, from its words, then its type of work, then its category. */
export function jobMapView(job: { task: string; group?: string | null; workType?: string | null }, today: string): JobMapView {
  for (const text of [job.task, job.workType, job.group]) {
    const words = (text ?? "").toLowerCase();
    const rule = RULES.find((item) => item.words.test(words));
    if (!rule) continue;
    if (!rule.planting) return { layers: rule.layers };
    if (rule.planting === "season") return { layers: rule.layers, planting: { year: plantingSeason(today), status: "Planned" } };
    // Hand release goes one planting year at a time, named in the job.
    const year = /\b(20[2-3]\d)\b/.exec(job.task)?.[1];
    return { layers: rule.layers, planting: { ...(year ? { year: Number(year) } : {}), status: "Planted" } };
  }
  return { layers: [] };
}

export function mapFeatureShown(layer: string, info: MapFeatureInfo, planting?: PlantingPick): boolean {
  if (layer !== "planting" || !planting) return true;
  return (planting.year === undefined || info.year === planting.year) && (planting.status === undefined || info.status === planting.status);
}

const DEPTH: Record<string, number> = { Point: 0, MultiPoint: 1, LineString: 1, MultiLineString: 2, Polygon: 2, MultiPolygon: 3 };
const round = (value: number) => Math.round(value * 1e6) / 1e6;

function cleanCoordinates(value: unknown, depth: number): unknown[] | null {
  if (!Array.isArray(value) || !value.length) return null;
  if (depth === 0) {
    const [lng, lat] = value as number[];
    if (typeof lng !== "number" || typeof lat !== "number" || !(Math.abs(lng) <= 180) || !(Math.abs(lat) <= 90)) return null;
    return [round(lng), round(lat)];
  }
  const parts = value.map((part) => cleanCoordinates(part, depth - 1));
  return parts.every((part) => part !== null) ? parts : null;
}

const MAX_DETAILS = 20;

/** The lines of a shape's card: a label and a value each, empty and broken ones left out. */
function cleanDetails(value: unknown): Array<[string, string]> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row): Array<[string, string]> => {
    if (!Array.isArray(row)) return [];
    const [label, text] = [row[0], row[1]].map((part) => (typeof part === "string" || typeof part === "number" ? String(part).trim() : ""));
    return label && text ? [[label.slice(0, 40), text.slice(0, 500)]] : [];
  }).slice(0, MAX_DETAILS);
}

/** One shape with only what the map uses, or null when it can't be drawn. */
export function cleanMapFeature(value: unknown): MapFeature | null {
  const { geometry, properties } = (value ?? {}) as { geometry?: { type?: unknown; coordinates?: unknown }; properties?: Record<string, unknown> | null };
  const depth = typeof geometry?.type === "string" ? DEPTH[geometry.type] : undefined;
  if (!geometry || depth === undefined) return null;
  const coordinates = cleanCoordinates(geometry.coordinates, depth);
  if (!coordinates) return null;
  const text = (key: string) => String(properties?.[key] ?? "").trim().slice(0, 80);
  const year = Number(properties?.year);
  const ha = Number(properties?.ha);
  const details = cleanDetails(properties?.details);
  return {
    type: "Feature", geometry: { type: geometry.type as string, coordinates },
    properties: {
      ...(text("name") ? { name: text("name") } : {}), ...(year >= 2000 && year < 2100 ? { year } : {}),
      ...(text("status") ? { status: text("status") } : {}), ...(ha > 0 ? { ha: Math.round(ha * 100) / 100 } : {}),
      ...(text("kind") ? { kind: text("kind") } : {}), ...(details.length ? { details } : {}),
    },
  };
}

/** West, south, east, north around some shapes. */
export function geometryBounds(geometries: unknown[]): [number, number, number, number] | null {
  let box: [number, number, number, number] | null = null;
  const visit = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") {
      const [lng, lat] = value as number[];
      box = box ? [Math.min(box[0], lng!), Math.min(box[1], lat!), Math.max(box[2], lng!), Math.max(box[3], lat!)] : [lng!, lat!, lng!, lat!];
      return;
    }
    value.forEach(visit);
  };
  geometries.forEach((geometry) => visit((geometry as { coordinates?: unknown } | null)?.coordinates));
  return box;
}
