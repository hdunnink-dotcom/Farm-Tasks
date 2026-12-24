import { describe, expect, it } from "vitest";
import { dateSerial, parseStaff } from "./budget-rows";
import { compareHours } from "./compare-hours";

const staff = parseStaff([["Kit", 30], ["Lou", 40]]);
const app = (name: string, date: string, hours: number, category = "Orchards") => ({ name, date, hours, category });
const row = (date: string, name: string, hours: number, project = "Orchards", notes = "") => [dateSerial(date) + 0.5, name, project, "", hours, notes];

describe("the app beside the sheet", () => {
  it("adds up per person, and shows only the days that are apart", () => {
    const { people, sheetRows } = compareHours("2027-01", [
      app("Kit Example", "2027-01-04", 4), app("Kit Example", "2027-01-04", 3.5), app("Kit Example", "2027-01-05", 8), app("Lou", "2027-01-05", 5),
    ], [
      row("2027-01-04", "Kit", 7.6), row("2027-01-05", "Kit", 6), row("2027-01-06", "Kit", 2), row("2027-01-05", "Lou", 5), row("2026-12-30", "Kit", 9),
    ], staff);
    expect(sheetRows).toBe(4);
    expect(people).toEqual([
      { name: "Kit", appHours: 15.5, sheetHours: 15.6, days: [
        { date: "2027-01-05", appHours: 8, sheetHours: 6, repeatedHours: 0 }, { date: "2027-01-06", appHours: 0, sheetHours: 2, repeatedHours: 0 },
      ] },
      { name: "Lou", appHours: 5, sheetHours: 5, days: [] },
    ]);
  });
  it("leaves yurts out on both sides", () => {
    expect(compareHours("2027-01", [app("Kit", "2027-01-04", 4, "Yurts")], [row("2027-01-04", "Kit", 6, "yurts")], staff)).toEqual({ sheetRows: 0, people: [] });
  });
  it("says how many hours are on rows the sheet has twice", () => {
    const { people } = compareHours("2027-01", [app("Kit", "2027-01-04", 4)], [row("2027-01-04", "Kit", 4, "Orchards", "Pruned"), row("2027-01-04", "Kit", 4, "Orchards", "Pruned")], staff);
    expect(people[0]!.days).toEqual([{ date: "2027-01-04", appHours: 4, sheetHours: 8, repeatedHours: 4 }]);
  });
  it("keeps someone who is only in one of the two, whatever the capitals", () => {
    expect(compareHours("2027-01", [app("sam", "2027-01-04", 2)], [row("2027-01-04", "Sam ", 2), row("2027-01-04", "Olive", 1)], staff).people.map(({ name, appHours, sheetHours }) => [name, appHours, sheetHours]))
      .toEqual([["Olive", 0, 1], ["sam", 2, 2]]);
  });
});
