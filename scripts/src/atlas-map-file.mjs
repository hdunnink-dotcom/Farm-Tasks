/**
 * Turns an Atlas GeoJSON export into the one file Harnold loads in Settings.
 *
 *   node scripts/src/atlas-map-file.mjs <folder with .geojson files> <farm-map.json>
 *
 * The export and the result hold the farm's real shapes: never commit either.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder, target] = process.argv.slice(2);
if (!folder || !target) throw new Error("Give the folder with the export and the file to write.");

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const named = (key) => (p) => ({ name: /^untitled/i.test(text(p[key])) ? "" : text(p[key]) });
const none = () => ({});

/** Atlas layer name to the app's layer, and what is kept of each shape. Null leaves a shape out. */
const SOURCES = {
  "35_75_Boundary": ["boundary", none],
  "Paddock Name+Ha": ["paddocks", (p) => ({ name: text(p.Name) || text(p.Number), ha: Number(/([\d.]+)\s*$/.exec(text(p["Name+Ha"]))?.[1]) || undefined })],
  "Orchards": ["orchards", named("name")],
  "Gullies": ["gullies", named("name")],
  "Wet ground": ["wet", (p) => (/^[12]/.test(text(p["Wet rating"])) ? {} : null)],
  "Nonn Productive zone": ["biogro", () => ({ name: "Non productive area" })],
  "Quarantine Zone": ["biogro", () => ({ name: "Quarantine area" })],
  "Planting zones all years (overview, do not edit)": ["planting", (p) => ({ name: text(p["Planting area"]), year: Number(p.Year), status: text(p.Status) })],
  "WEED, BROOM AND GORSE CONTROL": ["weeds", (p) => ({ year: Number(p.Year) || undefined })],
  "Broom and Corse control": ["weeds", () => ({ name: "Broom and gorse" })],
  "Culvert repairs": ["culverts", (p) => ({ name: `Culvert ${text(p.Title)}` })],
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
  "Completed upgrades": ["fences", named("name")],
  "2026 Completed": ["fences", named("name")],
  "2026 fencing": ["fence-work", (p) => ({ ...named("name")(p), year: 2026 })],
  "2027": ["fence-work", (p) => ({ ...named("name")(p), year: 2027 })],
  "Fence Repairs": ["fence-work", named("name")],
  "Gates ways": ["gates", (p) => (/not a gate/i.test(text(p.Note)) ? null : { name: [text(p["Gate ID"]), text(p["Gate name"]) || text(p.Paddocks)].filter(Boolean).join(" ") })],
  "Paddock connections": ["connections", (p) => ({ name: [text(p.From), text(p.To)].filter(Boolean).join(" to ") })],
  "Yards": ["yards", () => ({ name: "Yards" })],
};

/** Layers whose named shapes also go in the places list, and their folder there. */
const PLACE_FOLDERS = {
  orchards: "Orchards", gullies: "Gullies", paddocks: "Paddocks", planting: "Plantings", buildings: "Buildings and yards", yards: "Buildings and yards",
  troughs: "Water", tanks: "Water", pumps: "Water", gates: "Fences and gates",
};

const METRE = 1 / 111_000;
/** Drops points that are within half a metre of the line. */
function simplify(points, tolerance = 0.5 * METRE) {
  if (points.length < 5) return points;
  const squeeze = Math.cos((points[0][1] * Math.PI) / 180);
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    const [ax, ay] = points[first];
    const dx = (points[last][0] - ax) * squeeze;
    const dy = points[last][1] - ay;
    const length = Math.hypot(dx, dy);
    let furthest = 0;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const px = (points[i][0] - ax) * squeeze;
      const py = points[i][1] - ay;
      const away = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (away > furthest) { furthest = away; index = i; }
    }
    if (furthest > tolerance) { keep.add(index); stack.push([first, index], [index, last]); }
  }
  return points.filter((_, index) => keep.has(index));
}
const isLine = (value) => Array.isArray(value?.[0]) && typeof value[0][0] === "number";
const lighter = (coordinates) => {
  if (!Array.isArray(coordinates) || typeof coordinates[0] === "number") return coordinates;
  if (!isLine(coordinates)) return coordinates.map(lighter);
  const fewer = simplify(coordinates);
  const closed = String(coordinates[0]) === String(coordinates.at(-1));
  return closed && fewer.length < 4 ? coordinates : fewer;
};

const layers = {};
const unknown = [];
for (const file of readdirSync(folder, { recursive: true }).map(String).filter((name) => name.endsWith(".geojson")).sort()) {
  const layerName = file.split("/").at(-1).replace(/\.geojson$/, "");
  const source = SOURCES[layerName];
  if (!source) { unknown.push(layerName); continue; }
  const [key, keep] = source;
  for (const { geometry, properties } of JSON.parse(readFileSync(join(folder, file), "utf8")).features) {
    const kept = geometry && keep(properties ?? {});
    if (kept) (layers[key] ??= []).push({ type: "Feature", geometry: { type: geometry.type, coordinates: lighter(geometry.coordinates) }, properties: kept });
  }
}

const parts = ({ type, coordinates }) => (type.startsWith("Multi") ? coordinates : [coordinates]);
const places = new Map();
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

writeFileSync(target, JSON.stringify({ layers, places: [...places.values()] }));
for (const [key, features] of Object.entries(layers)) console.log(key.padEnd(12), features.length);
console.log("places".padEnd(12), places.size);
if (unknown.length) console.log("Left out, not known:", unknown.join("; "));
const found = new Set(readdirSync(folder, { recursive: true }).map((name) => String(name).split("/").at(-1).replace(/\.geojson$/, "")));
const missing = Object.keys(SOURCES).filter((name) => !found.has(name));
if (missing.length) console.log("NOT IN THE EXPORT, so their shapes disappear from the app if you load this file:", missing.join("; "));
