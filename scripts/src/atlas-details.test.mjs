import assert from "node:assert/strict";
import { test } from "node:test";
import { detailMaker, plainNote, plantType, sharesText, sizeText } from "./atlas-details.mjs";
import { areaOf, inside, lengthOf, pointsIn } from "./atlas-overlap.mjs";

/** A block on made-up ground at the equator: x and y in units of about 111 m. */
const block = (x, y, w = 1, h = 1) => ({ type: "Polygon", coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => [a / 1000, b / 1000])] });
const shape = (geometry, properties = {}) => ({ geometry, properties });
const OVERVIEW = "Planting zones all years (overview, do not edit)";
const zone = (geometry, name, year, status, plants, type = "Riparian") => shape(geometry, { "Planting area": name, Year: year, Status: status, Plants: plants, "Plant category": type });

test("measures", () => {
  assert.ok(Math.abs(areaOf(block(0, 0)) - 12_392) < 5);
  assert.ok(Math.abs(lengthOf({ type: "LineString", coordinates: [[0, 0], [0, 0.001], [0.001, 0.001]] }) - 222.6) < 0.5);
  const ring = { type: "Polygon", coordinates: [...block(0, 0, 4, 4).coordinates, ...block(1, 1, 2, 2).coordinates] };
  assert.equal(inside(ring, [0.002, 0.002]), false);
  assert.ok(Math.abs(areaOf(ring) / areaOf(block(0, 0)) - 12) < 0.01);
  assert.ok(pointsIn(block(0, 0)).length > 400);
});

test("a paddock says its soil, drainage, slope, resowing, troughs and planting", () => {
  const detailsOf = detailMaker({
    "Soil types": [shape(block(0, 0, 0.6, 1), { Soil: "Made up loam" }), shape(block(0.6, 0), { Soil: "Test clay" })],
    "s-map-soil-drainage-test": [shape(block(0, 0), { Drainage: "Well drained" })],
    "Slope classes": [shape(block(0, 0), { "Slope class": "2 Rolling 7-15 deg" })],
    "Resowing 2024": [shape(block(5, 5), {})], "Resowing 2025": [shape(block(0, 0, 0.5, 1), {})],
    "Troughs by paddock": [shape(null, { Paddock: "north", Trough: "Trough 1" })],
    [OVERVIEW]: [zone(block(0.1, 0.1, 0.2, 0.2), "Area A", 2025, "Planted", 1200), zone(block(0.9, 0.9), "Area B", 2027, "Planned", 5)],
  });
  const rows = Object.fromEntries(detailsOf("paddocks", { Name: "North ", Number: "9/1" }, block(0, 0)));
  assert.equal(rows["Paddock number"], "9/1");
  assert.equal(rows.Size, "1.24 ha");
  assert.equal(rows["Soil type"], "Made up loam 60%, Test clay 40%");
  assert.equal(rows.Drainage, "Well drained");
  assert.equal(rows.Slope, "Rolling");
  assert.equal(rows.Resown, "2025, about 50% of it");
  assert.equal(rows.Troughs, "Trough 1");
  assert.match(rows["Planted 2025"], /^Area A, 1,200 plants, \d+ m²$/);
  assert.ok(!("To plant 2027" in rows));
  assert.equal(Object.fromEntries(detailsOf("paddocks", {}, block(9, 9))).Resown, "Nothing on file");
});

test("a planting zone says what grows there, and the whole area when there is more", () => {
  const zones = [zone(block(0, 0), "Area A", 2025, "Planted", 30, "Wetland / swamp"), zone(block(2, 0), "Area A", 2025, "Planted", 12)];
  const rows = Object.fromEntries(detailMaker({ [OVERVIEW]: zones })("planting", zones[0].properties, zones[0].geometry));
  assert.deepEqual([rows["Plant type"], rows.Planted, rows.Plants, rows["Whole area"]], ["Wetland", "2025", "30", "42 plants, 2.48 ha"]);
});

test("a gully says when it was planted, or that nothing is on file", () => {
  const detailsOf = detailMaker({ [OVERVIEW]: [zone(block(0.2, 0.2, 0.2, 0.2), "Area A", 2026, "Planted", 1)] });
  assert.match(Object.fromEntries(detailsOf("gullies", {}, block(0, 0)))["Planted 2026"], /1 plant,/);
  assert.equal(Object.fromEntries(detailsOf("gullies", {}, block(8, 8))).Planting, "Nothing on file");
  assert.deepEqual(detailsOf("gullies", {}, { type: "Point", coordinates: [0, 0] }), []);
});

test("leaves out page code and empty lines", () => {
  assert.equal(plainNote('<pre id="x">Needs a\nnew gate</pre><br/><img src="C:/a.jpg"/>'), "Needs a new gate");
  assert.equal(plainNote("description: <br>comment: <br>activity:"), "");
  assert.deepEqual(detailMaker({})("troughs", { description: "<pre></pre>" }, null), []);
  assert.deepEqual(detailMaker({})("yards", {}, null), []);
  assert.equal(sizeText(0), "");
  assert.equal(sharesText([]), "");
  assert.equal(plantType("Wetland natives (wet spot)"), "Wetland");
});
