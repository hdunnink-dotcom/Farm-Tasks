import { describe, expect, it } from "vitest";
import { leaveRuns, smartlyCsv } from "./smartly";

const work = (memberId: string, date: string, hours: number, category: string) => ({ memberId, date, hours, category });
const settings = { employeeCodes: { kit: "K1", sam: "S1" }, departments: { Orchards: "2e", "Farm management": "1", "": "2e" } };

describe("leaveRuns", () => {
  const day = (date: string, kind = "annual", hours = 8) => ({ memberId: "kit", date, kind, hours });
  it("joins days of the same leave, over a weekend too", () => {
    expect(leaveRuns([day("2026-12-18"), day("2026-12-21"), day("2026-12-17"), day("2026-12-23"), day("2026-12-24", "sick", 4)])).toEqual([
      { memberId: "kit", kind: "annual", from: "2026-12-17", to: "2026-12-21", hours: 24 },
      { memberId: "kit", kind: "annual", from: "2026-12-23", to: "2026-12-23", hours: 8 },
      { memberId: "kit", kind: "sick", from: "2026-12-24", to: "2026-12-24", hours: 4 },
    ]);
  });
});

describe("smartlyCsv", () => {
  it("writes a line a day with the main department, days on the last line, then leave", () => {
    const { csv, totals } = smartlyCsv({
      entries: [
        work("kit", "2026-12-02", 5, "Orchards"), work("kit", "2026-12-01", 3, "Farm management"), work("kit", "2026-12-01", 2, "Orchards"),
        work("kit", "2026-12-01", 2, "Yurts"), work("lou", "2026-12-01", 8, "Orchards"), work("sam", "2026-12-03", 1.25, "Firewood"),
      ],
      leave: [{ memberId: "kit", date: "2026-12-03", kind: "sick", hours: 8 }, { memberId: "lou", date: "2026-12-03", kind: "sick", hours: 8 }],
      ...settings,
    });
    expect(csv).toBe([
      "#50,K1,1,5.00,1,0", "#50,K1,1,5.00,2e,2", "#50,S1,1,1.25,2e,1", "#60,K1,,8,,,03/12/2026,03/12/2026",
    ].join("\r\n"));
    expect(totals).toEqual([{ memberId: "kit", hours: 10, days: 2 }, { memberId: "sam", hours: 1.25, days: 1 }]);
  });
  it("names the categories without a department", () => {
    expect(smartlyCsv({ entries: [work("kit", "2026-12-01", 3, "Bees")], leave: [], employeeCodes: { kit: "K1" }, departments: {} }).noDepartment).toEqual(["Bees"]);
    expect(smartlyCsv({ entries: [work("kit", "2026-12-01", 3, "Bees")], leave: [], ...settings }).noDepartment).toEqual([]);
  });
});
