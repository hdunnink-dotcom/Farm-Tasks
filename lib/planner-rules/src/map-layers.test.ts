import { describe, expect, it } from "vitest";
import { cleanMapFeature, geometryBounds, jobMapView, MAP_GROUPS, MAP_LAYERS, mapFeatureShown } from "./map-layers";

const view = (task: string, extra = {}) => jobMapView({ task, group: "", workType: "", ...extra }, "2026-12-24");

describe("jobMapView", () => {
  it.each([
    ["Planting natives along the creek", { layers: ["planting", "gullies"], planting: { year: 2027, status: "Planned" } }],
    ["Hand release 2025 zones", { layers: ["planting", "gullies"], planting: { year: 2025, status: "Planted" } }],
    ["Hand release", { layers: ["planting", "gullies"], planting: { status: "Planted" } }],
    ["Spray blackberry in Gully 3", { layers: ["gullies", "weeds"] }],
    ["Fix leaking trough", { layers: ["troughs", "tanks", "pumps", "valves", "pipes"] }],
    ["Repair fence by the yards", { layers: ["fences", "fence-work", "gates"] }],
    ["Mow between the rows in the orchard", { layers: ["orchards", "biogro"] }],
    ["Move the steers to the next break", { layers: ["gates", "connections", "troughs", "yards"] }],
    ["Clear the culvert", { layers: ["culverts", "digger", "gullies", "tracks"] }],
    ["Book the digger", { layers: ["digger", "culverts", "tracks", "ponds", "pipes", "power"] }],
    ["Weed round the big pond", { layers: ["ponds", "streams", "gullies"] }],
    ["Build the beaver dam", { layers: ["ponds", "streams", "wetland", "gullies"] }],
    ["Check the pond pump", { layers: ["troughs", "tanks", "pumps", "valves", "pipes"] }],
    ["Look for the power cable", { layers: ["power", "buildings", "tracks"] }],
    ["Reply emails", { layers: [] }],
  ])("%s", (task, expected) => expect(view(task)).toEqual(expected));

  it("uses the category and type of work when the words say nothing", () => {
    expect(view("Tuesday job", { group: "Orchards" }).layers).toEqual(["orchards", "biogro"]);
    expect(view("Zone 4", { group: "Gullies & Natives", workType: "Hand release" })).toEqual({ layers: ["planting", "gullies"], planting: { status: "Planted" } });
  });

  it("takes next winter as the planting season", () => {
    const task = { task: "Plant natives", group: "", workType: "" };
    expect(jobMapView(task, "2027-06-01").planting?.year).toBe(2027);
    expect(jobMapView(task, "2027-10-01").planting?.year).toBe(2028);
  });
});

it("shows only the planting shapes a job needs", () => {
  const shape = { year: 2025, status: "Planted" };
  expect(mapFeatureShown("planting", shape, { year: 2025, status: "Planted" })).toBe(true);
  expect(mapFeatureShown("planting", shape, { year: 2027, status: "Planned" })).toBe(false);
  expect(mapFeatureShown("planting", shape)).toBe(true);
  expect(mapFeatureShown("gullies", {}, { year: 2027 })).toBe(true);
});

describe("cleanMapFeature", () => {
  const point = (coordinates: unknown) => ({ type: "Feature", geometry: { type: "Point", coordinates }, properties: {} });
  it("keeps what the map shows, and rounds", () => {
    expect(cleanMapFeature({ type: "Feature", geometry: { type: "Point", coordinates: [172.123456789, -41.987654321, 50] }, properties: { name: " Block A ", year: "2025", status: "Planted", owner: "Kit", ha: 1.234 } }))
      .toEqual({ type: "Feature", geometry: { type: "Point", coordinates: [172.123457, -41.987654] }, properties: { name: "Block A", year: 2025, status: "Planted", ha: 1.23 } });
  });
  it("keeps the lines for the card, without empty or broken ones", () => {
    const { properties } = cleanMapFeature({ ...point([172, -41]), properties: { kind: "Riparian", details: [["Soil", " Silt loam "], ["Empty", ""], ["", "x"], "text", ["Plants", 40], ["Odd", { a: 1 }]] } })!;
    expect(properties).toEqual({ kind: "Riparian", details: [["Soil", "Silt loam"], ["Plants", "40"]] });
    expect(cleanMapFeature({ ...point([172, -41]), properties: { details: "text" } })!.properties).toEqual({});
    expect(cleanMapFeature({ ...point([172, -41]), properties: { details: Array.from({ length: 50 }, () => ["a", "b".repeat(900)]) } })!.properties.details).toHaveLength(20);
  });
  it("refuses shapes it can't draw", () => {
    for (const wrong of [null, {}, point("x"), point([1]), point([500, 0]), point([172, NaN]), { type: "Feature", geometry: { type: "Circle", coordinates: [172, -41] } }, { type: "Feature", geometry: { type: "Polygon", coordinates: [172, -41] } }, { type: "Feature", geometry: { type: "LineString", coordinates: [] } }]) {
      expect(cleanMapFeature(wrong)).toBeNull();
    }
  });
});

it("finds the box around shapes", () => {
  expect(geometryBounds([{ type: "Point", coordinates: [172, -41] }, { type: "LineString", coordinates: [[172.1, -41.2], [172.3, -41.1]] }])).toEqual([172, -41.2, 172.3, -41]);
  expect(geometryBounds([null])).toBeNull();
});

it("gives every layer its own key", () => {
  expect(new Set(MAP_LAYERS.map((layer) => layer.key)).size).toBe(MAP_LAYERS.length);
});

it("has six groups, and starts with the farm, gullies, ponds and streams", () => {
  expect(MAP_GROUPS).toEqual(["Farm", "Gullies and planting", "Streams and ponds", "Water supply and services", "Fences and stock", "Work to do"]);
  expect([...new Set(MAP_LAYERS.map((layer) => layer.group))].sort()).toEqual([...MAP_GROUPS].sort());
  expect(MAP_LAYERS.filter((layer) => layer.start).map((layer) => layer.key).sort()).toEqual(["boundary", "buildings", "gullies", "orchards", "paddocks", "ponds", "streams", "tracks"]);
});
