import { expect, test } from "vitest";
import { atlasMap } from "./map";
import type { AtlasGeometry, AtlasShape } from "./shapes";

const point = (x: number, y = 0): AtlasGeometry => ({ type: "Point", coordinates: [x, y] });
const line = (...points: number[][]): AtlasGeometry => ({ type: "LineString", coordinates: points });
const block = (x: number): AtlasGeometry => ({ type: "Polygon", coordinates: [[[x, 0], [x + 0.001, 0], [x + 0.001, 0.001], [x, 0.001], [x, 0]]] });
const shape = (geometry: AtlasGeometry | null, properties: Record<string, unknown> = {}): AtlasShape => ({ geometry, properties });
const zone = (x: number, name: string, status: string, year: unknown = "") => shape(block(x), { "Planting area": name, Status: status, Year: year, "Plant category": "Riparian" });
const names = (features: unknown[] | undefined) => (features ?? []).map((feature) => (feature as { properties: { name?: string } }).properties.name);

test("puts each Atlas layer on its layer in the app", () => {
  const { layers, unknown } = atlasMap({
    Orchards: [shape(block(0), { name: " Block A " })], Tanks: [shape(point(1))], "Some other layer": [shape(point(2))],
    "Gates ways": [shape(point(3), { "Gate ID": "G1", Paddocks: "North, South" }), shape(point(4), { "Gate ID": "G2", Note: "Not a gate" })],
    Troughs: [shape(null, { name: "No shape" })],
  });
  expect(names(layers.orchards)).toEqual(["Block A"]);
  expect(names(layers.tanks)).toEqual(["Tank"]);
  expect(names(layers.gates)).toEqual(["G1 North, South"]);
  expect(layers.troughs).toEqual([]);
  expect(unknown).toEqual(["Some other layer"]);
});

test("takes the plantings from the layer of each year, without what was never planted", () => {
  const { layers, places } = atlasMap({
    "Planting zones 2026": [zone(0, "Area A", "Planted", "2026"), zone(1, "Area B", "Not planted", "2026"), zone(2, "Area C", "Planted")],
    "Planting zones 2027": [zone(3, "Area B", "Planned"), zone(4, "Area B", "Planned")],
    "Planting zones all years (overview, do not edit)": [zone(5, "Old copy", "Planted", "2026")],
  });
  expect(layers.planting!.map((feature) => { const { name, year, status } = (feature as { properties: Record<string, unknown> }).properties; return [name, year, status]; }))
    .toEqual([["Area A", 2026, "Planted"], ["Area C", 2026, "Planted"], ["Area B", 2027, "Planned"], ["Area B", 2027, "Planned"]]);
  // Two plant types in one area are one place.
  expect(places.map(({ atlasRef, subgroup, geometry }) => [atlasRef, subgroup, (geometry as AtlasGeometry).type])).toEqual([
    ["planting|2026|Area A", "2026", "Polygon"], ["planting|2026|Area C", "2026", "Polygon"], ["planting|2027|Area B", "2027", "MultiPolygon"],
  ]);
});

test("draws a fence once when it is in two layers, and keeps the work still to do apart", () => {
  const fence = line([0, 0], [0.001, 0]);
  const { layers } = atlasMap({
    "All upgrades so far (since 2024)": [shape(fence, { name: "Old name" })], "2026 fencing (done)": [shape(fence, { name: "Same fence" }), shape(line([0, 0], [0, 0.001]), { name: "New fence" })],
    "2027 fencing (to do)": [shape(fence, { name: "To do" })],
  });
  expect(names(layers.fences)).toEqual(["Old name", "New fence"]);
  expect(names(layers["fence-work"])).toEqual(["To do"]);
  // Two valves on one spot are both real.
  expect(names(atlasMap({ Valves: [shape(point(0), { name: "V1" }), shape(point(0), { name: "V2" })] }).layers.valves)).toEqual(["V1", "V2"]);
});

test("says which layers did not come", () => {
  const { missing } = atlasMap({ Orchards: [], "Planting zones 2027": [] });
  expect(missing).toContain("Gullies");
  expect(missing).toContain("Slope classes");
  expect(missing).not.toContain("Orchards");
  expect(missing).not.toContain("Planting zones");
  expect(atlasMap({ Orchards: [] }).missing).toContain("Planting zones");
});

test("gives two shapes with one name their own place, and drops points on a straight line", () => {
  const { layers, places } = atlasMap({ Troughs: [shape(point(0), { name: "Trough" }), shape(point(1), { name: "Trough" })], "No GPS": [shape(line([0, 0], [0.001, 0], [0.002, 0], [0.003, 0], [0.004, 0.004]))] });
  expect(places.map(({ atlasRef, name }) => [atlasRef, name])).toEqual([["troughs|Trough", "Trough"], ["troughs|Trough 2", "Trough 2"]]);
  expect((layers.pipes![0] as { geometry: AtlasGeometry }).geometry.coordinates).toEqual([[0, 0], [0.003, 0], [0.004, 0.004]]);
});
