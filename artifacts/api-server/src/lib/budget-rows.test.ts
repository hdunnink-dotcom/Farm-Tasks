import { describe, expect, it } from "vitest";
import {
  budgetTotals, budgetYear, dateSerial, invoiceFor, labourCells, mergeMonth, monthHoursByName, monthRows, parseStaff, sheetId, staffFor, unmappedCategories,
} from "./budget-rows";

const STAFF = [
  ["Kit", 30, "Full time", "", "kit@example.com"],
  ["Lou", 40, "~25 hrs/wk", "Contractor", "lou@example.com"],
  ["Sam", 20, "Casual"],
  ["Ari", "", "", "Gets the month summary and the Smartly file", "ari@example.com"],
  ["Noa", "", "", "", "noa@example.com"],
  [""],
  ["Other table", 5],
];

describe("staff list", () => {
  it("reads rates, contractors and who gets the summary, up to the first gap", () => {
    expect(parseStaff(STAFF)).toEqual([
      { name: "Kit", rate: 30, contractor: false, email: "kit@example.com", getsSummary: false, getsSmartly: false },
      { name: "Lou", rate: 40, contractor: true, email: "lou@example.com", getsSummary: false, getsSmartly: false },
      { name: "Sam", rate: 20, contractor: false, email: "", getsSummary: false, getsSmartly: false },
      { name: "Ari", rate: null, contractor: false, email: "ari@example.com", getsSummary: true, getsSmartly: true },
      { name: "Noa", rate: null, contractor: false, email: "noa@example.com", getsSummary: false, getsSmartly: false },
    ]);
  });
  it("never gives the summary to someone with a pay rate", () => {
    expect(parseStaff([["Kit", 30, "", "summary", "kit@example.com"]])[0]!.getsSummary).toBe(false);
  });
  it("matches a member on their name or first name", () => {
    const staff = parseStaff(STAFF);
    expect(staffFor("kit Example", staff)?.name).toBe("Kit");
    expect(staffFor("Kitty", staff)).toBeUndefined();
  });
});

describe("hours rows", () => {
  const row = (date: string, name: string, project = "Orchards", hours = 1) => [dateSerial(date) + 0.5, name, project, "", hours, ""];
  it("counts days the way the sheet does", () => {
    expect(dateSerial("2026-03-02")).toBe(46083);
  });
  it("makes the rows, without yurts", () => {
    const entry = { date: "2026-12-01", hours: 2.5, category: "Orchards", activity: "Pruning", note: "Two rows left", taskTitle: "Prune the plums", location: "Stonefruit", taskId: "a" };
    expect(monthRows([
      { ...entry, name: "Kit" },
      { ...entry, name: "Kit", taskId: "other-farm-management-meetings", taskTitle: "Farm management: Meetings", location: "", note: "" },
      { ...entry, name: "Kit", category: "Yurts" },
    ])).toEqual([
      [dateSerial("2026-12-01") + 0.5, "Kit", "Orchards", "Pruning", 2.5, "Stonefruit: Prune the plums. Two rows left"],
      [dateSerial("2026-12-01") + 0.5, "Kit", "Orchards", "Pruning", 2.5, ""],
    ]);
  });
  it("replaces one month and leaves every other row as it was", () => {
    const old = [row("2026-10-01", "Kit"), row("2026-11-03", "Kit"), row("2026-11-03", "Kit", "Farm managment"), row("2026-12-02", "Lou")];
    const merged = mergeMonth(old, "2026-11", [row("2026-11-04", "Lou"), row("2026-11-04", "Kit")]);
    expect(merged.rows.map((line) => `${line[0]} ${line[1]}`)).toEqual([
      `${dateSerial("2026-10-01") + 0.5} Kit`, `${dateSerial("2026-11-04") + 0.5} Kit`, `${dateSerial("2026-11-04") + 0.5} Lou`, `${dateSerial("2026-12-02") + 0.5} Lou`,
    ]);
    expect(merged).toMatchObject({ firstChanged: 1, removed: 2 });
    expect(mergeMonth(merged.rows, "2026-11", [row("2026-11-04", "Lou"), row("2026-11-04", "Kit")]).firstChanged).toBe(4);
  });
  it("won't touch rows whose date it can't read", () => {
    expect(() => mergeMonth([["3 Nov", "Kit", "", "", 1, ""]], "2026-11", [])).toThrow(/date/);
  });
  it("adds up what the sheet has for a month, per person", () => {
    expect(monthHoursByName([row("2026-11-03", "Kit", "Orchards", 3), row("2026-11-04", "Kit Example", "", 2.25), row("2026-12-01", "Kit", "", 9)], "2026-11", parseStaff(STAFF)))
      .toEqual(new Map([["Kit", 5.25]]));
  });
  it("names categories the sheet doesn't know", () => {
    expect(unmappedCategories(["Orchards", "Bees", "Yurts"], [["orchards ", "Orchards"], ["", ""]])).toEqual(["Bees"]);
  });
});

describe("budget table", () => {
  const top = [
    ["LABOUR"], ["Budget year starts", "", dateSerial("2026-03-01")], ["Category", "Type", "Mar", "Apr"], [], [],
    ["Orchards TOTAL", "Budget", 10, 4], ["Orchards TOTAL", "Actual", 12, 6], ["Orchards VARIANCE", "Var", 2, 2],
    ["Firewood TOTAL", "Budget", 0, 0], ["Firewood TOTAL", "Actual", 0, 0],
    ["Unmapped TOTAL", "Actual", 0, 3], ["GRAND TOTAL", "Budget", 10, 4],
  ];
  it("starts the budget year in March", () => {
    expect([budgetYear("2027-02"), budgetYear("2027-03")]).toEqual([2026, 2027]);
  });
  it("reads a month's budget and actual hours", () => {
    expect(budgetTotals(top, "2026-04")).toEqual([{ name: "Orchards", budget: 4, actual: 6 }, { name: "Unmapped", budget: null, actual: 3 }]);
  });
  it("gives nothing when the sheet is set to another year", () => {
    expect(budgetTotals(top, "2027-04")).toBeNull();
  });
});

describe("contractor invoices", () => {
  const line = (amount: number, period: string, description = "Labour services (20 hrs)", category = "Lou") =>
    ["", "", "Supplier", amount, description, "", category, "", "", "lou.pdf", "", period];
  const log = [["Committed At"], line(800, "Dec 2026"), line(100, "Dec 2026", "Mats", "Tree planting"), line(500, "Nov 2026")];
  it("matches on the amount, with or without GST", () => {
    expect(invoiceFor(log, "Lou", "2026-12", 800)).toEqual({ status: "matches", amount: 800, hours: 20, files: ["lou.pdf"] });
    expect(invoiceFor([line(920, "Dec 2026")], "Lou", "2026-12", 800).status).toBe("matches");
    expect(invoiceFor(log, "Lou", "2026-12", 760).status).toBe("differs");
    expect(invoiceFor([line(400, "Dec 2026"), line(400, "Dec 2026")], "Lou", "2026-12", 800)).toMatchObject({ status: "matches", hours: 40 });
  });
  it("reads amounts and periods however they were typed", () => {
    const typed = ["", "", "", "$1,200.00", "Labour", "", "lou", "", "", "", "", dateSerial("2026-12-01")];
    expect(invoiceFor([typed], "Lou", "2026-12", 1200)).toEqual({ status: "matches", amount: 1200, hours: null, files: [] });
  });
  it("says when none is in", () => {
    expect(invoiceFor(log, "Lou", "2027-01", 800)).toEqual({ status: "none", amount: 0, hours: null, files: [] });
  });
});

describe("own labour on the projects tab", () => {
  const tab = [
    ["Budget 2027"], ["Line", "2026 budget", "Own labour hours", "Own labour cost"],
    ["Firewood sales"], ["Fencing (carry-over)"], [" Gates"], ["Tree planting 2027"], ["Firewood"], ["Solar farm"],
  ];
  const work = (category: string, activity: string, hours: number, cost: number | null = hours * 10) => ({ category, activity, hours, cost });
  it("fills each project's hours and cost, and names what has no line", () => {
    expect(labourCells(tab, [
      work("Projects", "New fencing and yards", 3), work("Projects", "New fencing and yards", 2), work("Firewood", "Cutting", 4),
      work("Gullies & Natives", "Planting", 6), work("Gullies & Natives", "Weed control", 9), work("Projects", "Meat venture", 7),
    ])).toEqual({
      columns: { hours: 2, cost: 3 },
      cells: [
        { row: 3, hours: 5, cost: 50 }, { row: 5, hours: 6, cost: 60 }, { row: 6, hours: 4, cost: 40 }, { row: 7, hours: 0, cost: 0 },
      ],
      noLine: ["Meat venture"],
    });
  });
  it("needs the two columns", () => {
    expect(labourCells([["Line", "2026 budget"], ["Firewood"]], [work("Firewood", "Cutting", 4)])).toBeNull();
  });
});

it("takes a sheet id out of a link", () => {
  expect(sheetId(" https://docs.google.com/spreadsheets/d/abcDEF123_-abcDEF123_-/edit?gid=0#gid=0 ")).toBe("abcDEF123_-abcDEF123_-");
  expect(sheetId("abcDEF123_-abcDEF123_-")).toBe("abcDEF123_-abcDEF123_-");
  expect(sheetId("the budget sheet")).toBeNull();
});
