import { describe, expect, it } from "vitest";
import { checkRound, checkState, isPartPlanted, isPlantedNow, plantedCounts, plantingSeason, releaseState, type PlantMark } from "./plantings";

const mark = (kind: PlantMark["kind"], day: string, extra: Partial<PlantMark> = {}): PlantMark => ({ id: `${kind}-${day}`, placeId: "a", kind, day, note: "", byName: "Kit", taskId: "", fromJob: false, at: `${day}T01:00:00Z`, ...extra });
const FROM = "2026-09-01";
const state = (marks: PlantMark[], extra = {}) => releaseState({ marks, year: 2025, from: FROM, planned: false, ...extra });

describe("hand release round", () => {
  it("is done once the whole area was released since the round started", () => {
    expect(state([])).toBe("todo");
    expect(state([mark("released", "2026-08-31")])).toBe("todo");
    expect(state([mark("released", "2026-09-01")])).toBe("done");
    expect(state([mark("part", "2026-10-01")])).toBe("part");
    expect(state([mark("part", "2026-10-01"), mark("released", "2026-10-09"), mark("part", "2026-11-01")])).toBe("done");
  });

  it("says when it has a day in the plan, unless part is done already", () => {
    expect(state([], { planned: true })).toBe("planned");
    expect(state([mark("part", "2026-10-01")], { planned: true })).toBe("part");
  });

  it("leaves plants that went in after the round started for the next one", () => {
    expect(state([], { year: 2027 })).toBe("new");
    expect(state([mark("planted", "2027-05-20")], { year: 2027 })).toBe("new");
    expect(state([mark("planted", "2027-05-20"), mark("released", "2027-06-20")], { year: 2027 })).toBe("done");
    expect(state([mark("planted", "2027-05-20")], { year: 2027, from: "2027-09-01" })).toBe("todo");
    // Planted this winter, before the spring round.
    expect(state([], { year: 2026 })).toBe("todo");
  });
});

describe("planted or not", () => {
  it("follows Atlas until somebody says otherwise in the app; the last word wins", () => {
    expect(isPlantedNow(true, [])).toBe(true);
    expect(isPlantedNow(false, [])).toBe(false);
    expect(isPlantedNow(true, [mark("unplanted", "2026-12-28")])).toBe(false);
    expect(isPlantedNow(false, [mark("planted", "2027-05-20", { at: "2027-05-20T01:00:00Z" }), mark("unplanted", "2026-12-28")])).toBe(true);
    expect(isPlantedNow(false, [mark("released", "2027-05-20")])).toBe(false);
  });

  it("goes by when it was said, not by the day it is about", () => {
    expect(isPlantedNow(false, [mark("unplanted", "2027-06-02", { at: "2027-06-02T01:00:00Z" }), mark("planted", "2027-05-20", { at: "2027-06-03T01:00:00Z" })])).toBe(true);
  });
});

describe("what really went in", () => {
  const kanuka = (plants: number) => [{ name: "Kunzea ericoides", common: "kānuka", plants }];
  const part = (day: string, plants: number) => mark("partPlanted", day, { counts: kanuka(plants) });

  it("adds up every planting day, most first", () => {
    expect(plantedCounts([])).toEqual([]);
    expect(plantedCounts([part("2027-05-18", 40), mark("planted", "2027-08-31", { counts: [...kanuka(10), { name: "Carex secta", common: "pūrei", plants: 90 }] }), mark("released", "2027-11-09")]))
      .toEqual([{ name: "Carex secta", common: "pūrei", plants: 90 }, { name: "Kunzea ericoides", common: "kānuka", plants: 50 }]);
  });

  it("is partly planted until the rest is in", () => {
    expect([isPartPlanted(false, [part("2027-05-18", 40)]), isPlantedNow(false, [part("2027-05-18", 40)])]).toEqual([true, false]);
    const all = [part("2027-05-18", 40), mark("planted", "2027-08-31")];
    expect([isPartPlanted(false, all), isPlantedNow(false, all)]).toEqual([false, true]);
    expect(isPartPlanted(true, [part("2027-05-18", 40)])).toBe(false);
  });

  it("starts again after somebody says it is not planted yet", () => {
    const marks = [part("2027-05-18", 40), mark("unplanted", "2027-05-19")];
    expect([plantedCounts(marks), isPartPlanted(false, marks)]).toEqual([[], false]);
    expect(plantedCounts([...marks, part("2027-05-20", 7)])).toEqual(kanuka(7));
  });
});

it("counts from September for next winter's planting", () => {
  expect(plantingSeason("2026-08-31")).toBe(2026);
  expect(plantingSeason("2026-12-29")).toBe(2027);
  expect(plantingSeason("2027-05-01")).toBe(2027);
});

describe("the check twice a year", () => {
  const FROM_SPRING = checkRound("2026-12-29").from;
  const check = (marks: PlantMark[], job: "none" | "open" | "done" = "none") => checkState({ marks, from: FROM_SPRING, jobOf: () => job }).state;

  it("is due every spring from September and every autumn from March", () => {
    expect(checkRound("2026-12-29")).toEqual({ from: "2026-09-01", until: "2027-02-28", name: "Spring 2026" });
    expect(checkRound("2027-02-28").from).toBe("2026-09-01");
    expect(checkRound("2027-03-01")).toEqual({ from: "2027-03-01", until: "2027-08-31", name: "Autumn 2027" });
    expect(checkRound("2027-09-01").name).toBe("Spring 2027");
    expect(checkRound("2027-12-01").until).toBe("2028-02-29");
  });

  it("goes by the last check of this round", () => {
    expect(check([])).toBe("due");
    expect(check([mark("good", "2026-08-31"), mark("released", "2026-12-01")])).toBe("due");
    expect(check([mark("good", "2026-10-01")])).toBe("good");
    expect(check([mark("good", "2026-10-01"), mark("needsWeedwack", "2026-11-01")])).toBe("work");
    expect(check([mark("needsWeedwack", "2026-10-01"), mark("good", "2026-11-01")])).toBe("good");
    // Two on one day: the last one said counts.
    expect(check([mark("good", "2026-11-01", { at: "2026-11-01T03:00:00Z" }), mark("needsSpray", "2026-11-01")])).toBe("good");
  });

  it("follows the job made for it", () => {
    expect(check([mark("needsSpray", "2026-11-01")], "open")).toBe("planned");
    expect(check([mark("needsSpray", "2026-11-01")], "done")).toBe("good");
    expect(check([mark("needsSpray", "2026-11-01"), mark("released", "2026-11-05")])).toBe("work");
    expect(check([mark("needsRelease", "2026-11-01"), mark("released", "2026-11-05")])).toBe("good");
    expect(check([mark("needsRelease", "2026-11-01"), mark("released", "2026-10-05")])).toBe("work");
  });

  it("does not count as released or planted", () => {
    expect(state([mark("good", "2026-10-01"), mark("needsRelease", "2026-10-02")])).toBe("todo");
    expect(isPlantedNow(false, [mark("good", "2026-10-01")])).toBe(false);
  });
});
