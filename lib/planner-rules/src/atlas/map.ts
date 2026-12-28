/**
 * Turns the layers of the farm map in Atlas into what the app draws and lists.
 * Only names of layers and columns are here. The shapes are the farm's own: never commit them.
 */
import { detailMaker, plantType } from "./details";
import { closeTo, inside, pointsAlong } from "./overlap";
import { isLeftOut, plantingYear, type AtlasGeometry, type AtlasSources } from "./shapes";

export type { AtlasSources } from "./shapes";

type Properties = Record<string, unknown>;
type Kept = { name?: string; year?: number; ha?: number; status?: string; kind?: string };
type Source = [layer: string, keep: (properties: Properties, geometry: AtlasGeometry, sources: AtlasSources) => Kept | null];
type MapShape = { type: "Feature"; geometry: AtlasGeometry; properties: Kept & { details?: Array<[string, string]> } };
export type AtlasPlace = { atlasRef: string; name: string; group: string; subgroup: string; geometry: AtlasGeometry };
export type AtlasMap = { layers: Record<string, MapShape[]>; places: AtlasPlace[]; unknown: string[]; missing: string[] };

const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const named = (key: string) => (p: Properties): Kept => ({ name: /^untitled/i.test(text(p[key])) ? "" : text(p[key]) });
const none = (): Kept => ({});
const plantingOf = (year: number) => (p: Properties): Kept | null => (isLeftOut(p.Status) ? null : { name: text(p["Planting area"]), year, status: text(p.Status), kind: plantType(p["Plant category"]) });
/** The number in "2 Medium (5-10 ha)" is only there to sort by. */
const flowSize = (value: unknown) => /^\d*\s*(\w+)/.exec(text(value))?.[1] ?? "";
const firstYear = (value: unknown) => Number(/20\d\d/.exec(text(value))?.[0]) || undefined;
const planned = (name: string, year?: number): Kept => ({ name, status: "Planned", ...(year ? { year } : {}) });

/** Streams have no name of their own, so they get the one of the gully they run through. Those off the farm are left out. */
function streamOf(p: Properties, geometry: AtlasGeometry, sources: AtlasSources): Kept | null {
  const farm = sources["35_75_Boundary"] ?? [];
  if (geometry.type === "Point") {
    const site = /\d+$/.exec(text(p.name))?.[0] ?? "";
    // The test sites are measured by phone, at the road.
    return farm.length && !farm.some((part) => closeTo(part.geometry, geometry.coordinates as [number, number], 30)) ? null : { name: `Water test site ${site}`.trim(), kind: "Water test site" };
  }
  const points = pointsAlong(geometry).filter((point) => !farm.length || farm.some((part) => inside(part.geometry, point)));
  if (!points.length) return null;
  const [most] = (sources.Gullies ?? []).map((gully) => ({ name: text(gully.properties?.name), share: points.filter((point) => inside(gully.geometry, point)).length / points.length })).sort((a, b) => b.share - a.share);
  if (!most?.name || most.share < 0.3) return { name: "" };
  return { name: `${most.name === most.name.toUpperCase() && /^[A-Z]+$/.test(most.name) ? most.name.charAt(0) + most.name.slice(1).toLowerCase() : most.name} stream` };
}
/** The first culverts were copied to the digger jobs, with a priority. */
const isDiggerJob = (geometry: AtlasGeometry, sources: AtlasSources): boolean => {
  const [x, y] = geometry.coordinates as [number, number];
  return (sources["Digger jobs"] ?? []).some((job) => job.geometry?.type === "Point" && Math.hypot((job.geometry.coordinates as number[])[0]! - x, (job.geometry.coordinates as number[])[1]! - y) < 5 * METRE);
};
/** A copy of the planting years that runs behind. */
const PLANTING_COPY = "Planting zones all years (overview, do not edit)";

/** Atlas layer name to the app's layer, and what is kept of each shape. Null leaves a shape out. */
const SOURCES: Record<string, Source> = {
  "35_75_Boundary": ["boundary", none],
  "Paddock Name+Ha": ["paddocks", (p) => ({ name: text(p.Name) || text(p.Number), ha: Number(/([\d.]+)\s*$/.exec(text(p["Name+Ha"]))?.[1]) || undefined })],
  "Orchards": ["orchards", named("name")],
  "Gullies": ["gullies", named("name")],
  "Wet ground": ["wet", (p) => (/^[12]/.test(text(p["Wet rating"])) ? {} : null)],
  "Nonn Productive zone": ["biogro", () => ({ name: "Non productive area" })],
  "Quarantine Zone": ["biogro", () => ({ name: "Quarantine area" })],
  "WEED, BROOM AND GORSE CONTROL": ["weeds", (p) => ({ year: Number(p.Year) || undefined })],
  "Broom and Corse control": ["weeds", () => ({ name: "Broom and gorse" })],
  "Culvert repairs": ["culverts", (p, geometry, sources) => (isDiggerJob(geometry, sources) ? null : { name: `Culvert ${text(p.Title)}` })],
  "Digger jobs": ["digger", (p) => ({ name: `Digger job ${text(p.Title)}`, kind: `Priority ${text(p.Priority)}` })],
  "Ponds and dams": ["ponds", (p) => ({ name: text(p.Name), kind: text(p.Kind) })],
  "Water ways": ["streams", streamOf],
  "Water flow lines": ["floods", (p) => ({ kind: flowSize(p["Flow size"]) })],
  // Long term and on hold have no year: those stay in Atlas.
  "Slow water plan, dams and wetland cells": ["wetland", (p) => (/^20\d\d$/.test(text(p["Priority year"])) ? planned(`${text(p.Kind)} ${text(p["Site ID"])}`, firstYear(p["Priority year"])) : null)],
  "Top 10 builds and the wet area they give": ["wetland", (p) => planned(text(p.Build), firstYear(p["Year in the dam plan"]))],
  "2027: three wetland sites (slide 10)": ["wetland", (p) => planned(`Wetland site ${text(p.Site)}`, 2027)],
  "Powerline route": ["power", (p) => ({ name: text(p.name) || "Power line" })],
  "Power source": ["power", (p) => ({ name: text(p.Name) || "Power line" })],
  "Farm tracks": ["tracks", (p) => (text(p.Status) === "Proposed" ? null : named("Name")(p))],
  "Building footprints": ["buildings", (p) => ({ name: text(p.Name).replace(/ \(to confirm\)/, "") })],
  "Water - Pipe runs (GPS)": ["pipes", named("name")],
  "Main Feedline Shed - Top Tank": ["pipes", named("name")],
  "Pond pump - Settlement tank": ["pipes", named("name")],
  "Settlement tank  - Pumphouse": ["pipes", () => ({ name: "Settlement tank to pump house" })],
  "No GPS": ["pipes", () => ({ name: "Pipe, route not measured" })],
  "Troughs": ["troughs", named("name")],
  "Tanks": ["tanks", () => ({ name: "Tank" })],
  "Pumps": ["pumps", named("name")],
  "Valves": ["valves", (p) => ({ name: text(p.name) || "Valve" })],
  "Quick connectors": ["valves", (p) => ({ name: text(p.name) || "Quick connector" })],
  "Exisitng fencing": ["fences", named("name")],
  "All upgrades so far (since 2024)": ["fences", named("name")],
  "2026 fencing (done)": ["fences", named("name")],
  "2027 fencing (to do)": ["fence-work", (p) => ({ ...named("name")(p), year: 2027 })],
  "Fence Repairs": ["fence-work", named("name")],
  "Gates ways": ["gates", (p) => (/not a gate/i.test(text(p.Note)) ? null : { name: [text(p["Gate ID"]), text(p["Gate name"]) || text(p.Paddocks)].filter(Boolean).join(" ") })],
  "Paddock connections": ["connections", (p) => ({ name: [text(p.From), text(p.To)].filter(Boolean).join(" to ") })],
  "Yards": ["yards", () => ({ name: "Yards" })],
};

/** Layers that are not drawn: they only fill in the cards. */
const FOR_CARDS = [
  { name: "Soil types", words: /^Soil types$/ }, { name: "Soil drainage", words: /^s-map-soil-drainage/ }, { name: "Slope classes", words: /^Slope classes$/ },
  { name: "Resowing", words: /^Resowing 20\d\d$/ }, { name: "Troughs by paddock", words: /^Troughs by paddock$/ },
];

/** Layers whose named shapes also go in the places list, and their folder there. */
const PLACE_FOLDERS: Record<string, string> = {
  orchards: "Orchards", gullies: "Gullies", paddocks: "Paddocks", planting: "Plantings", buildings: "Buildings and yards", yards: "Buildings and yards",
  troughs: "Water", tanks: "Water", pumps: "Water", gates: "Fences and gates", ponds: "Water",
};

const METRE = 1 / 111_000;
/** Drops points that are within half a metre of the line. */
function simplify(points: number[][], tolerance = 0.5 * METRE): number[][] {
  if (points.length < 5) return points;
  const squeeze = Math.cos((points[0]![1]! * Math.PI) / 180);
  const keep = new Set([0, points.length - 1]);
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const [ax, ay] = points[first] as [number, number];
    const [bx, by] = points[last] as [number, number];
    const dx = (bx - ax) * squeeze;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let furthest = 0;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const px = (points[i]![0]! - ax) * squeeze;
      const py = points[i]![1]! - ay;
      const away = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (away > furthest) { furthest = away; index = i; }
    }
    if (furthest > tolerance) { keep.add(index); stack.push([first, index], [index, last]); }
  }
  return points.filter((_, index) => keep.has(index));
}
const isLine = (value: unknown): value is number[][] => Array.isArray(value) && Array.isArray(value[0]) && typeof value[0][0] === "number";
const lighter = (coordinates: unknown): unknown => {
  if (!Array.isArray(coordinates) || typeof coordinates[0] === "number") return coordinates;
  if (!isLine(coordinates)) return coordinates.map(lighter);
  const fewer = simplify(coordinates);
  const closed = String(coordinates[0]) === String(coordinates.at(-1));
  return closed && fewer.length < 4 ? coordinates : fewer;
};

/** The layers the app draws, the places list, and what was missing from or strange in the Atlas layers. */
export function atlasMap(sources: AtlasSources): AtlasMap {
  const detailsOf = detailMaker(sources);
  const layers: Record<string, MapShape[]> = {};
  const unknown: string[] = [];
  for (const [layerName, shapes] of Object.entries(sources)) {
    const year = plantingYear(layerName);
    const source: Source | undefined = year ? ["planting", plantingOf(year)] : SOURCES[layerName];
    if (!source) { if (!FOR_CARDS.some(({ words }) => words.test(layerName)) && layerName !== PLANTING_COPY) unknown.push(layerName); continue; }
    const [key, keep] = source;
    const drawn = (layers[key] ??= []);
    const seen = new Set(drawn.map(({ geometry }) => JSON.stringify(geometry)));
    for (const { geometry, properties } of shapes) {
      const p = { ...properties, ...(year ? { Year: year } : {}) };
      const kept = geometry && keep(p, geometry, sources);
      if (!kept) continue;
      const light = { type: geometry.type, coordinates: lighter(geometry.coordinates) };
      // Some fences are in the layer of their year and in the one with all upgrades.
      if (key === "fences" && seen.has(JSON.stringify(light))) continue;
      seen.add(JSON.stringify(light));
      const details = detailsOf(key, p, geometry);
      drawn.push({ type: "Feature", geometry: light, properties: { ...kept, ...(details.length ? { details } : {}) } });
    }
  }
  return { layers, places: placesOf(layers), unknown, missing: missingFrom(sources) };
}

function missingFrom(sources: AtlasSources): string[] {
  const names = Object.keys(sources);
  return [
    ...Object.keys(SOURCES).filter((name) => !sources[name]), ...(names.some(plantingYear) ? [] : ["Planting zones"]),
    ...FOR_CARDS.filter(({ words }) => !names.some((name) => words.test(name))).map(({ name }) => name),
  ];
}

const parts = ({ type, coordinates }: AtlasGeometry) => (type.startsWith("Multi") ? (coordinates as unknown[]) : [coordinates]);

function placesOf(layers: Record<string, MapShape[]>): AtlasPlace[] {
  const places = new Map<string, AtlasPlace>();
  for (const [key, group] of Object.entries(PLACE_FOLDERS)) {
    for (const { geometry, properties } of layers[key] ?? []) {
      if (!properties.name) continue;
      const subgroup = key === "planting" ? String(properties.year) : "";
      let atlasRef = [key, subgroup, properties.name].filter(Boolean).join("|");
      const known = places.get(atlasRef);
      if (known && key === "planting") {
        // An area with several plant types is one place.
        known.geometry = { type: "MultiPolygon", coordinates: [...parts(known.geometry), ...parts(geometry)] };
        continue;
      }
      let name = properties.name;
      for (let count = 2; places.has(atlasRef); count += 1) { name = `${properties.name} ${count}`; atlasRef = `${key}|${name}`; }
      places.set(atlasRef, { atlasRef, name, group, subgroup, geometry });
    }
  }
  return [...places.values()];
}
