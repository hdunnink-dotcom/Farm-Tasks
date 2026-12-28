import { describe, expect, it } from "vitest";
import { isPlantedNow, plantingSeason, releaseState, type PlantMark } from "./plantings";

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

it("counts from September for next winter's planting", () => {
  expect(plantingSeason("2026-08-31")).toBe(2026);
  expect(plantingSeason("2026-12-29")).toBe(2027);
  expect(plantingSeason("2027-05-01")).toBe(2027);
});
