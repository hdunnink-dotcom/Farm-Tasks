/**
 * The way round the button in Atlas: turns a folder with an Atlas GeoJSON export into the file Harnold can load in Settings.
 *
 *   pnpm --filter @workspace/scripts exec tsx src/atlas-map-file.ts <folder with .geojson files> <farm-map.json>
 *
 * The export and the result hold the farm's real shapes: never commit either.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { atlasMap } from "@workspace/planner-rules/atlas";

const [folder, target] = process.argv.slice(2);
if (!folder || !target) throw new Error("Give the folder with the export and the file to write.");
const files = readdirSync(folder, { recursive: true }).map(String).filter((name) => name.endsWith(".geojson")).sort();
const { layers, places, unknown, missing } = atlasMap(Object.fromEntries(files.map((file) => [basename(file, ".geojson"), JSON.parse(readFileSync(join(folder, file), "utf8")).features])));

for (const [key, shapes] of Object.entries(layers)) console.log(key.padEnd(12), shapes.length);
console.log("places".padEnd(12), places.length);
if (unknown.length) console.log("Left out, not known:", unknown.join("; "));
if (missing.length) throw new Error(`Not in the export, so shapes would disappear from the app: ${missing.join("; ")}`);
writeFileSync(target, JSON.stringify({ layers, places }));
