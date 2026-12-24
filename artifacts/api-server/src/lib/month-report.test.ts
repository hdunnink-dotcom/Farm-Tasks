import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { dateSerial, parseStaff } from "./budget-rows";
import { plainText, summaryPdf, timesheetPdf } from "./month-pdf";
import { buildReport, personCategories } from "./month-report";

const entry = (memberId: string, date: string, hours: number, extra = {}) => ({
  memberId, memberName: memberId === "kit" ? "Kit Example" : "Lou", taskId: "job", taskTitle: "Prune the plums", location: "Stonefruit", date, hours,
  category: "Orchards", activity: "Pruning", note: "", savedOn: date, changed: false, changedByName: "", ...extra,
});
const sheet = {
  staff: parseStaff([["Kit", 30, "", "", "kit@example.com"], ["Lou", 40, "", "Contractor"]]),
  top: [["Budget year starts", "", dateSerial("2026-03-01")], ["Category", "Type", "Dec"], ["Orchards TOTAL", "Budget", 10], ["Orchards TOTAL", "Actual", 12]],
  invoices: [["", "", "Lou", 120, "3 hrs", "", "Lou", "", "", "lou.pdf", "", "Dec 2026"]],
};
const entries = [
  entry("lou", "2026-12-02", 3), entry("kit", "2026-12-03", 2.25, { category: "" }), entry("kit", "2026-12-02", 4),
  entry("kit", "2026-12-02", 5, { category: "Yurts" }),
];

describe("buildReport", () => {
  const report = buildReport("2026-12", entries, sheet);
  it("gives each person's farm hours and pay, without yurts", () => {
    expect(report).toMatchObject({ label: "December 2026", reference: "PAY-DEC-2026", totalPay: 307.5, budget: [{ name: "Orchards", budget: 10, actual: 12 }] });
    expect(report.people.map(({ name, hours, days, pay, contractor, invoice }) => ({ name, hours, days, pay, contractor, invoice: invoice?.status ?? null }))).toEqual([
      { name: "Kit", hours: 6.25, days: 2, pay: 187.5, contractor: false, invoice: null },
      { name: "Lou", hours: 3, days: 1, pay: 120, contractor: true, invoice: "matches" },
    ]);
    expect(personCategories(report.people[0]!)).toEqual([{ category: "No category", hours: 2.25, pay: 67.5 }, { category: "Orchards", hours: 4, pay: 120 }]);
  });
  it("leaves pay open for someone not in the staff list", () => {
    expect(buildReport("2026-12", entries, { ...sheet, staff: [] }).people[0]).toMatchObject({ name: "Kit Example", rate: null, pay: null });
  });
});

describe("PDFs", () => {
  it("prints text the font has, and plain letters for what it hasn't", () => {
    expect(plainText("Ngātīmoti – 50% “done” 🌱\n next")).toBe("Ngatimoti – 50% “done” next");
  });
  it("runs a long month over pages and keeps odd text from breaking it", async () => {
    const long = Array.from({ length: 90 }, (_, index) => entry("kit", `2026-12-${String((index % 28) + 1).padStart(2, "0")}`, 1, { note: `Cleared gorse ${"and more ".repeat(index % 25)}🌿`, taskTitle: "x".repeat(200) }));
    const report = buildReport("2026-12", [...long, ...entries], sheet);
    const single = await PDFDocument.load(await timesheetPdf(report, report.people[0]!));
    expect(single.getPageCount()).toBeGreaterThan(2);
    expect(single.getTitle()).toBe("Timesheet Kit December 2026");
    const summary = await PDFDocument.load(await summaryPdf(report, "2026-12-31"));
    expect(summary.getPageCount()).toBe(single.getPageCount() + 2);
  });
});
