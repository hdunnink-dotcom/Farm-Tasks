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

const props = (features: unknown[] | undefined) => (features ?? []).map((feature) => (feature as { properties: Record<string, unknown> }).properties);
const rowsOf = (feature: Record<string, unknown>) => Object.fromEntries((feature.details ?? []) as Array<[string, string]>);

test("puts ponds on the map and in the places list, dams as points", () => {
  const { layers, places } = atlasMap({ "Ponds and dams": [
    shape(block(0), { Name: "Top pond", Kind: "Pond", Where: "Behind the shed", "Size m2": 395, Note: "" }), shape(point(1), { Name: "Kit dam", Kind: "Dam", Where: "Block A", "Size m2": 0, Note: "Built 2026" }),
  ] });
  expect(props(layers.ponds)).toEqual([
    { name: "Top pond", kind: "Pond", details: [["Where", "Behind the shed"], ["Size", "395 m²"]] }, { name: "Kit dam", kind: "Dam", details: [["Where", "Block A"], ["Note", "Built 2026"]] },
  ]);
  expect(places.map(({ name, group }) => [name, group])).toEqual([["Top pond", "Water"], ["Kit dam", "Water"]]);
});

test("names a stream after its gully and leaves out those off the farm", () => {
  const { layers } = atlasMap({
    "35_75_Boundary": [shape(block(0))], Gullies: [shape({ type: "Polygon", coordinates: [[[0, 0], [0.001, 0], [0.001, 0.0004], [0, 0.0004], [0, 0]]] }, { name: "Block A" })],
    "Water ways": [
      shape(line([0.0005, -0.002], [0.0005, 0.0006]), { name: "", description: "Unknown Line Type" }), shape(line([0.0001, 0.0009], [0.0009, 0.0009])), shape(line([0.5, 0], [0.5, 0.001])),
      shape(point(0.0005, 0.0005), { name: "Fresh Water Monitoring site 2", description: "https://example.com/sheet" }), shape(point(0.5), { name: "Fresh Water Monitoring site 9" }),
    ],
  });
  expect(props(layers.streams)).toEqual([
    { name: "Block A stream", details: [["Length", "289 m"]] }, { name: "", details: [["Length", "89 m"]] }, { name: "Water test site 2", kind: "Water test site" },
  ]);
});

test("takes the dams and wetlands with a year, and leaves long term and on hold in Atlas", () => {
  const dam = (year: string, status = "Proposed") => shape(point(0), { "Site ID": `D${year}`, Kind: "Dam", Structure: "Leaky woody weir", Height: "0.4 m", "Priority year": year, Status: status, "Pond area (m2)": "50", Materials: "6 stakes", "Gully block": "Block A" });
  const build = (when: string) => shape(block(0), { Rank: "1", Build: "Gully A, top", Type: "Wetland", "Expected wet area m2": "850", "Year in the dam plan": when, "What to build": "Low bund", "Check first": "Walk it" });
  const { layers } = atlasMap({
    "Slow water plan, dams and wetland cells": [dam("2028"), dam("Long term"), dam("Hold", "Hold"), dam("Wetland cell")],
    "Top 10 builds and the wet area they give": [build("Not set"), build("2029 to 2031")],
    "2027: three wetland sites (slide 10)": [shape(block(0), { Site: "3", Where: "Top end", "Water held m3": "280", "What to build": "One low dam", "Check first": "Room for the digger" })],
  });
  expect(props(layers.wetland).map(({ name, year, status }) => [name, year, status])).toEqual([
    ["Dam D2028", 2028, "Planned"], ["Gully A, top", undefined, "Planned"], ["Gully A, top", 2029, "Planned"], ["Wetland site 3", 2027, "Planned"],
  ]);
  expect(rowsOf(props(layers.wetland)[0]!)).toEqual({ "To build": "2028", Type: "Leaky woody weir", Gully: "Block A", Height: "0.4 m", "Pond behind it": "50 m²", Materials: "6 stakes" });
  expect(rowsOf(props(layers.wetland)[1]!)).toEqual({ "To build": "No year yet", Type: "Wetland", "Wet area": "850 m²", "What to build": "Low bund", "Check first": "Walk it" });
});

test("shows digger jobs with their priority, and a culvert only when it is not a digger job", () => {
  const { layers } = atlasMap({
    "Digger jobs": [shape(point(0), { Title: "5", Priority: "4", Notes: "Replace culvert" })],
    "Culvert repairs": [shape(point(0.00001), { Title: "1", Notes: "Same one" }), shape(point(0.01), { Title: "2", Notes: "Another" })],
  });
  expect(props(layers.digger)).toEqual([{ name: "Digger job 5", kind: "Priority 4", details: [["Priority", "4"], ["Note", "Replace culvert"]] }]);
  expect(names(layers.culverts)).toEqual(["Culvert 2"]);
});

test("draws the power line and where water runs after heavy rain", () => {
  const { layers } = atlasMap({
    "Powerline route": [shape(line([0, 0], [0.001, 0]), { name: "Shed to east end", description: "Measured by GPS" })], "Power source": [shape(point(0), { Name: "Fence energiser" }), shape(line([0, 0], [0, 0.001]), { Name: "" })],
    "Water flow lines": [shape(line([0, 0], [0.001, 0]), { "Flow size": "1 Large (over 10 ha)", "Catchment (ha)": "16.2" })],
  });
  expect(names(layers.power)).toEqual(["Shed to east end", "Fence energiser", "Power line"]);
  expect(props(layers.floods)).toEqual([{ kind: "Large", details: [["Flow", "Large (over 10 ha)"], ["Water comes from", "16.2 ha"]] }]);
});
