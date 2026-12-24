import { NOT_IN_BUDGET } from "@workspace/planner-rules";
import { serialDate, staffFor, type Rows, type StaffRow } from "./budget-rows";

export type HoursApart = { date: string; appHours: number; sheetHours: number; repeatedHours: number };
export type MonthCompareValue = { sheetRows: number; people: Array<{ name: string; appHours: number; sheetHours: number; days: HoursApart[] }> };

/** Clocks and typed hours are never quite the same; from here on a day is worth a look. */
const APART = 0.25;
const round = (hours: number) => Math.round(hours * 100) / 100;
const leftOut = new Set(NOT_IN_BUDGET.map((name) => name.toLowerCase()));

/** A month's hours in the app beside the budget sheet's, by person and day. */
export function compareHours(month: string, entries: Array<{ name: string; date: string; hours: number; category: string }>, rows: Rows, staff: StaffRow[]): MonthCompareValue {
  const people = new Map<string, { name: string; days: Map<string, HoursApart> }>();
  const dayOf = (rawName: string, date: string) => {
    const name = staffFor(rawName, staff)?.name ?? rawName.trim();
    const person = people.get(name.toLowerCase()) ?? { name, days: new Map<string, HoursApart>() };
    people.set(name.toLowerCase(), person);
    const day = person.days.get(date) ?? { date, appHours: 0, sheetHours: 0, repeatedHours: 0 };
    person.days.set(date, day);
    return day;
  };
  for (const entry of entries) {
    if (entry.date.startsWith(month) && !leftOut.has(entry.category.toLowerCase())) dayOf(entry.name, entry.date).appHours += entry.hours;
  }
  let sheetRows = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    const [date, name, project, , hours] = row;
    if (typeof date !== "number" || typeof hours !== "number" || leftOut.has(String(project ?? "").trim().toLowerCase())) continue;
    const on = serialDate(date);
    if (!on.startsWith(month)) continue;
    sheetRows += 1;
    const day = dayOf(String(name ?? ""), on);
    day.sheetHours += hours;
    const same = JSON.stringify(row.slice(0, 6));
    if (seen.has(same)) day.repeatedHours += hours;
    seen.add(same);
  }
  return {
    sheetRows,
    people: [...people.values()].map(({ name, days }) => {
      const all = [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
        .map((day) => ({ ...day, appHours: round(day.appHours), sheetHours: round(day.sheetHours), repeatedHours: round(day.repeatedHours) }));
      const sum = (key: "appHours" | "sheetHours") => round(all.reduce((total, day) => total + day[key], 0));
      return { name, appHours: sum("appHours"), sheetHours: sum("sheetHours"), days: all.filter((day) => Math.abs(day.appHours - day.sheetHours) >= APART) };
    }).sort((a, b) => a.name.localeCompare(b.name, "en-NZ")),
  };
}
