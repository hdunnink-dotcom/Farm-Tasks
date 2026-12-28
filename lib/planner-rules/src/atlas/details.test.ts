import { expect, test } from "vitest";
import { detailMaker, plainNote, plantType, sharesText, sizeText } from "./details";
import { areaOf, inside, lengthOf, pointsIn } from "./overlap";
import type { AtlasGeometry, AtlasShape } from "./shapes";

/** A block on made-up ground at the equator: x and y in units of about 111 m. */
const block = (x: number, y: number, w = 1, h = 1): AtlasGeometry => ({ type: "Polygon", coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => [a! / 1000, b! / 1000])] });
const shape = (geometry: AtlasGeometry | null, properties: Record<string, unknown> = {}): AtlasShape => ({ geometry, properties });
const zone = (geometry: AtlasGeometry, name: string, status: string, plants: number, type = "Riparian") => shape(geometry, { "Planting area": name, Status: status, Plants: plants, "Plant category": type });

test("measures", () => {
  expect(Math.abs(areaOf(block(0, 0)) - 12_392) < 5).toBe(true);
  expect(Math.abs(lengthOf({ type: "LineString", coordinates: [[0, 0], [0, 0.001], [0.001, 0.001]] }) - 222.6) < 0.5).toBe(true);
  const rings = (geometry: AtlasGeometry) => geometry.coordinates as unknown[];
  const ring = { type: "Polygon", coordinates: [...rings(block(0, 0, 4, 4)), ...rings(block(1, 1, 2, 2))] };
  expect(inside(ring, [0.002, 0.002])).toEqual(false);
  expect(Math.abs(areaOf(ring) / areaOf(block(0, 0)) - 12) < 0.01).toBe(true);
  expect(pointsIn(block(0, 0)).length > 400).toBe(true);
});

test("a paddock says its soil, drainage, slope, resowing, troughs and planting", () => {
  const detailsOf = detailMaker({
    "Soil types": [shape(block(0, 0, 0.6, 1), { Soil: "Made up loam" }), shape(block(0.6, 0), { Soil: "Test clay" })],
    "s-map-soil-drainage-test": [shape(block(0, 0), { Drainage: "Well drained" })],
    "Slope classes": [shape(block(0, 0), { "Slope class": "2 Rolling 7-15 deg" })],
    "Resowing 2024": [shape(block(5, 5), {})], "Resowing 2025": [shape(block(0, 0, 0.5, 1), {})],
    "Troughs by paddock": [shape(null, { Paddock: "north", Trough: "Trough 1" })],
    "Planting zones 2025": [zone(block(0.1, 0.1, 0.2, 0.2), "Area A", "Planted", 1200), zone(block(0.4, 0.4, 0.2, 0.2), "Area C", "Not planted", 7)],
    "Planting zones 2027": [zone(block(0.9, 0.9), "Area B", "Planned", 5)],
  });
  const rows = Object.fromEntries(detailsOf("paddocks", { Name: "North ", Number: "9/1" }, block(0, 0)));
  expect(rows["Paddock number"]).toEqual("9/1");
  expect(rows.Size).toEqual("1.24 ha");
  expect(rows["Soil type"]).toEqual("Made up loam 60%, Test clay 40%");
  expect(rows.Drainage).toEqual("Well drained");
  expect(rows.Slope).toEqual("Rolling");
  expect(rows.Resown).toEqual("2025, about 50% of it");
  expect(rows.Troughs).toEqual("Trough 1");
  expect(rows["Planted 2025"]).toMatch(/^Area A, 1,200 plants, \d+ m²$/);
  expect(!("To plant 2027" in rows)).toBe(true);
  expect(Object.fromEntries(detailsOf("paddocks", {}, block(9, 9))).Resown).toEqual("Nothing on file");
});

test("a planting zone says what grows there, and the whole area when there is more", () => {
  const zones = [zone(block(0, 0), "Area A", "Planted", 30, "Wetland / swamp"), zone(block(2, 0), "Area A", "Planted", 12)];
  const rows = Object.fromEntries(detailMaker({ "Planting zones 2025": zones })("planting", { ...zones[0]!.properties, Year: 2025 }, zones[0]!.geometry!));
  expect([rows["Plant type"], rows.Planted, rows.Plants, rows["Whole area"]]).toEqual(["Wetland", "2025", "30", "42 plants, 2.48 ha"]);
});

test("a gully says when it was planted, or that nothing is on file", () => {
  const detailsOf = detailMaker({ "Planting zones 2026": [zone(block(0.2, 0.2, 0.2, 0.2), "Area A", "Planted", 1)] });
  expect(Object.fromEntries(detailsOf("gullies", {}, block(0, 0)))["Planted 2026"]).toMatch(/1 plant,/);
  expect(Object.fromEntries(detailsOf("gullies", {}, block(8, 8))).Planting).toEqual("Nothing on file");
  expect(detailsOf("gullies", {}, { type: "Point", coordinates: [0, 0] })).toEqual([]);
});

test("leaves out page code and empty lines", () => {
  const spot = { type: "Point", coordinates: [0, 0] };
  expect(plainNote('<pre id="x">Needs a\nnew gate</pre><br/><img src="C:/a.jpg"/>')).toEqual("Needs a new gate");
  expect(plainNote("description: <br>comment: <br>activity:")).toEqual("");
  expect(detailMaker({})("troughs", { description: "<pre></pre>" }, spot)).toEqual([]);
  expect(detailMaker({})("yards", {}, spot)).toEqual([]);
  expect(sizeText(0)).toEqual("");
  expect(sharesText([])).toEqual("");
  expect(plantType("Wetland natives (wet spot)")).toEqual("Wetland");
});
