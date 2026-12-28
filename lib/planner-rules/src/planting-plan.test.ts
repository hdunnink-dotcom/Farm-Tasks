import { describe, expect, it } from "vitest";
import { comparePlanting, parsePlantingPlan, speciesFor, splitPlants, type PlantingPlan } from "./planting-plan";

const mixes = [
  ["Mixes and prices"],
  [],
  ["Species", "Common name", "Nursery", "Grade", "Price override", "Unit price", "Dryland", "Wetland", "Special", "Notes", "", "Mix for each map category"],
  ["Tallus testus", "tall one", "North", "RT", "", 9, 0.5, "", "", "a note", "", "Plant category on the map", "Mix"],
  ["Smallus testus", "small one", "South", "RT", "", 9, 0.3, 0.4, 1, "", "", "Dryland / terrestrial", "Dryland"],
  ["Wettus testus", "wet one", "South", "RT", "", 9, "20.0%", 0.6, "", "", "", "Wetland / swamp", "Wetland"],
  [],
  ["", "", "", "", "", "", "", "", "", "", "", "Exceptions for one area"],
  ["", "", "", "", "", "", "", "", "", "", "", "Planting area", "Plant category", "Mix"],
  ["", "", "", "", "", "", "", "", "", "", "", "Far corner", "Dryland / terrestrial", "Special"],
  ["Mix total (must be 100%)", "", "", "", "", "", 1, 1, 1],
  ["Year", "Where", "Species", "Plants", "Notes"],
  [2027, "Extra", "Wettus testus", 50, ""],
];
const areas = [
  ["Areas"],
  ["Year", "Planting area", "Area ha", "Plants", "Zones", "Categories", "Status"],
  [2027, "Fern bank", 0.2, 101, 2, "Dryland / terrestrial, Wetland / swamp", "Planned"],
  ["2025", "Old bank", "0.100", "1,250", "1", "Riparian", "Planted"],
  [],
  ["Not on the map (type these in by hand)"],
  ["Year", "Planting area", "Area ha", "Plants", "Notes"],
  [2027, "Screen", "", 2500, "to confirm"],
];
const plan = parsePlantingPlan({ mixes, areas })!;

describe("the planting plan sheet", () => {
  it("reads the mixes, the exceptions and the areas, and leaves the prices", () => {
    expect(plan.species[0]).toEqual({ name: "Tallus testus", common: "tall one", nursery: "North", shares: { Dryland: 0.5 } });
    expect(plan.species).toHaveLength(3);
    expect(plan.species[2]!.shares).toEqual({ Dryland: 0.2, Wetland: 0.6 });
    expect(plan.mixFor).toEqual({ Dryland: "Dryland", Wetland: "Wetland" });
    expect(plan.exceptions).toEqual([{ area: "Far corner", kind: "Dryland", mix: "Special" }]);
    expect(plan.areas).toEqual([{ year: 2027, name: "Fern bank", plants: 101, status: "Planned" }, { year: 2025, name: "Old bank", plants: 1250, status: "Planted" }]);
    expect(plan.offMap).toEqual([{ year: 2027, name: "Screen", plants: 2500, note: "to confirm" }]);
    expect(plan.extras).toEqual([{ year: 2027, where: "Extra", species: "Wettus testus", plants: 50 }]);
    expect(JSON.stringify(plan)).not.toContain("9");
  });

  it("is not read when the tabs look different", () => {
    expect(parsePlantingPlan({ mixes: [["Something else"]], areas })).toBeNull();
    expect(parsePlantingPlan({ mixes, areas: [["Something else"]] })).toBeNull();
  });
});

describe("the species in an area", () => {
  it("always add up to the plants, with the rounding in the largest share", () => {
    expect(splitPlants(101, [0.5, 0.3, 0.2])).toEqual([51, 30, 20]);
    expect(splitPlants(3, [0.5, 0.3, 0.2])).toEqual([1, 1, 1]);
    expect(splitPlants(1, [0.25, 0.25, 0.25, 0.25]).reduce((sum, n) => sum + n, 0)).toBe(1);
    expect(splitPlants(1, [0.25, 0.25, 0.25, 0.25]).every((n) => n >= 0)).toBe(true);
    expect(splitPlants(0, [0.5, 0.5])).toEqual([0, 0]);
  });

  it("go by the plant type, and by the area's own mix where the sheet gives one", () => {
    expect(speciesFor(plan, "Fern bank", "Wetland", 10)).toEqual([{ name: "Wettus testus", common: "wet one", nursery: "South", plants: 6 }, { name: "Smallus testus", common: "small one", nursery: "South", plants: 4 }]);
    expect(speciesFor(plan, "far corner", "Dryland", 10).map(({ name, plants }) => [name, plants])).toEqual([["Smallus testus", 10]]);
    expect(speciesFor(plan, "Fern bank", "Tagasaste", 10)).toEqual([]);
  });
});

describe("the sheet beside the map", () => {
  const compare = (onMap: Array<{ year: number; name: string; plants: number }>, sheet: PlantingPlan["areas"]) => comparePlanting(onMap, sheet);
  const row = (year: number, name: string, plants: number) => ({ year, name, plants, status: "" });

  it("shows only what differs", () => {
    expect(compare([{ year: 2025, name: "Same", plants: 10 }, { year: 2025, name: "Less", plants: 388 }, { year: 2024, name: "New", plants: 0 }],
      [row(2025, "same ", 10), row(2025, "Less", 650), row(2026, "Gone", 5)])).toEqual([
      { year: 2024, name: "New", map: 0, sheet: null, sheetYear: null },
      { year: 2025, name: "Less", map: 388, sheet: 650, sheetYear: 2025 },
      { year: 2026, name: "Gone", map: null, sheet: 5, sheetYear: 2026 },
    ]);
  });

  it("sees an area that sits in another year as one difference", () => {
    expect(compare([{ year: 2025, name: "Moved", plants: 10 }], [row(2026, "Moved", 10)])).toEqual([{ year: 2025, name: "Moved", map: 10, sheet: 10, sheetYear: 2026 }]);
    // The same name in two years is two areas.
    expect(compare([{ year: 2027, name: "Twice", plants: 1 }, { year: 2029, name: "Twice", plants: 2 }], [row(2027, "Twice", 1), row(2029, "Twice", 2)])).toEqual([]);
  });
});
