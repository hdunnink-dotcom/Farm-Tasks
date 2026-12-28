import { describe, expect, it } from "vitest";
import { catchCounts, catchesFor, TRAP_KINDS, trapState } from "./traps";

const check = (day: string, caught = "", count = 0) => ({ day, caught, count });

describe("traps", () => {
  it("is due once it was not checked for the days it should be", () => {
    expect(trapState({ everyDays: 14, setDay: "2026-12-01", checks: [] }, "2026-12-14")).toEqual({ due: false, dueDay: "2026-12-15", lastDay: "" });
    expect(trapState({ everyDays: 14, setDay: "2026-12-01", checks: [] }, "2026-12-15").due).toBe(true);
    expect(trapState({ everyDays: 14, setDay: "2026-12-01", checks: [check("2026-12-20"), check("2026-12-10")] }, "2026-12-29")).toEqual({ due: false, dueDay: "2027-01-03", lastDay: "2026-12-20" });
  });

  it("adds up what was caught, most first, from a day on", () => {
    const checks = [check("2026-12-20", "Rat", 2), check("2026-12-10", "Stoat", 1), check("2026-12-01", "Rat", 1), check("2026-11-01", "Rat", 9), check("2026-12-05")];
    expect(catchCounts(checks, "2026-12-01")).toEqual([["Rat", 3], ["Stoat", 1]]);
  });

  it("offers what each kind of trap can catch, and always something else", () => {
    expect(catchesFor("Codling moth trap")[0]).toBe("Codling moth");
    expect(catchesFor("Rat and stoat trap")).toContain("Stoat");
    expect(TRAP_KINDS.find(({ kind }) => kind === "Goodnature trap")?.everyDays).toBe(30);
    expect(catchesFor("Goodnature trap")).toContain("Stoat");
    expect(catchesFor("Made up")).toContain("Rat");
    for (const { kind } of TRAP_KINDS) expect(catchesFor(kind).at(-1)).toBe("Something else");
  });
});
