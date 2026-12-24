import { describe, expect, it } from "vitest";
import { editLines, listPeriod, periodBefore } from "./tick-lists";

describe("weekly and monthly lists", () => {
  it("starts again on Monday and on the 1st", () => {
    expect(["2026-12-27", "2026-12-28", "2027-01-03"].map((date) => listPeriod("week", date))).toEqual(["2026-12-21", "2026-12-28", "2026-12-28"]);
    expect(["2026-12-31", "2027-01-01"].map((date) => listPeriod("month", date))).toEqual(["2026-12", "2027-01"]);
  });
  it("knows the one before, over the new year too", () => {
    expect([periodBefore("week", "2027-01-04"), periodBefore("month", "2027-01")]).toEqual(["2026-12-28", "2026-12"]);
  });
  it("keeps a line's ticks when lines move, are reworded or are added", () => {
    const line = (id: string, text: string) => ({ id, text, addedOn: "2026-12-01" });
    const before = [line("a", "Oil"), line("b", "Water"), line("c", "Tyres")];
    let next = 0;
    const edit = (texts: string[]) => editLines(before, texts, "2026-12-24", () => `new${(next += 1)}`).map(({ id, text }) => `${id} ${text}`);
    expect(edit(["Tyres", " Oil ", "", "Water"])).toEqual(["c Tyres", "a Oil", "b Water"]);
    expect(edit(["Oil", "Water troughs", "Tyres"])).toEqual(["a Oil", "b Water troughs", "c Tyres"]);
    expect(edit(["Oil", "Fuel", "Water", "Tyres"])).toEqual(["a Oil", "new1 Fuel", "b Water", "c Tyres"]);
    expect(edit(["Oil", "Oil"])).toEqual(["a Oil", "b Oil"]);
    expect(editLines([], ["Oil"], "2026-12-24", () => "n")).toEqual([{ id: "n", text: "Oil", addedOn: "2026-12-24" }]);
  });
});
