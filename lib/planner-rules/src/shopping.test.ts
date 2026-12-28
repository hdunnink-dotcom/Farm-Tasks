import { describe, expect, it } from "vitest";
import { maybeInput, neededDay } from "./shopping";

describe("things to buy", () => {
  it("spots what could go on the land", () => {
    for (const name of ["Fish fertiliser", "Clover seed", "20 kg gypsum", "Potting mix", "Roundup", "Copper spray"]) expect(maybeInput(name)).toBe(true);
    for (const name of ["Fence staples", "Copper pipe 15 mm", "Limestone chip for the track", "Engine oil", "Spray gun nozzle", "Seed trays"]) expect(maybeInput(name)).toBe(false);
  });

  it("needs it by the typed day, or else the job's next day", () => {
    expect(neededDay("2027-01-09", ["2027-01-05"], "2026-12-28")).toBe("2027-01-09");
    expect(neededDay("", ["2027-01-12", "2026-12-20", "2027-01-05"], "2026-12-28")).toBe("2027-01-05");
    expect(neededDay("", ["2026-12-20", "2026-12-21"], "2026-12-28")).toBe("2026-12-21");
    expect(neededDay("", [], "2026-12-28")).toBe("");
  });
});
