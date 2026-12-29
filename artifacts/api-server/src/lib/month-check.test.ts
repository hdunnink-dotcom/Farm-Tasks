import { describe, expect, it } from "vitest";
import { checkMonth, monthDates, type CheckInput } from "./month-check";

const kit = { clerkId: "kit", displayName: "Kit", workDays: [2, 3, 4], oddJobs: false };
const entry = (date: string, hours: number, extra = {}) => ({
  memberId: "kit", memberName: "Kit", taskId: "job", taskTitle: "Hand release the top block", location: "Gully 5", date, hours,
  category: "Gullies & Natives", activity: "Hand release", note: "", savedOn: date, changed: false, changedByName: "", ...extra,
});
const submitted = (date: string, hours: number) => ({ memberId: "kit", memberName: "Kit", date, hours, submittedAt: `${date}T05:00:00Z` });
const run = (input: Partial<CheckInput>) => checkMonth({
  month: "2026-11", today: "2026-12-01", members: [kit], entries: [], history: [], days: [], leave: [], clocks: [], employees: new Set(), ...input,
});
const kinds = (input: Partial<CheckInput>) => run(input).map((flag) => `${flag.kind} ${flag.date}`);

describe("monthDates", () => {
  it("gives a month's first and last day", () => {
    expect(monthDates("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthDates("2026-13")).toBeNull();
    expect(monthDates("2026-1")).toBeNull();
  });
});

describe("checkMonth", () => {
  it("finds work days with nothing on them, up to today", () => {
    expect(kinds({ today: "2026-11-05" })).toEqual(["missing 2026-11-03", "missing 2026-11-04", "missing 2026-11-05"]);
    expect(kinds({ today: "2026-11-05", days: [submitted("2026-11-03", 0)], leave: [{ memberId: "kit", date: "2026-11-04", kind: "sick", hours: 8 }] }))
      .toEqual(["missing 2026-11-05"]);
  });
  it("expects no hours on a public holiday, but asks about leave for an employee", () => {
    const christmas = { month: "2026-12", today: "2026-12-28", members: [{ ...kit, workDays: [5] }], days: [submitted("2026-12-04", 0), submitted("2026-12-11", 0), submitted("2026-12-18", 0)] };
    expect(kinds(christmas)).toEqual([]);
    expect(kinds({ ...christmas, employees: new Set(["kit"]) })).toEqual(["holiday 2026-12-25"]);
  });
  it("compares the clock with the hours on jobs", () => {
    const clock = (date: string, finish: string | null) => ({ memberId: "kit", memberName: "Kit", date, start: "08:02", finish, breakMinutes: finish ? 30 : 0, changedByName: "" });
    const day = (date: string, hours: number) => ({ entries: [entry(date, hours)], days: [submitted(date, hours)] });
    const texts = (input: Partial<CheckInput>) => run({ today: "2026-11-03", ...input }).map((flag) => `${flag.level}: ${flag.text}`);
    expect(texts({ clocks: [clock("2026-11-03", "16:32")], ...day("2026-11-03", 8) })).toEqual([]);
    expect(texts({ clocks: [clock("2026-11-03", "16:32")], ...day("2026-11-03", 6) })).toEqual(["look: 8 h on the clock, 6 h on jobs (8:02 to 16:32, 30 min break)."]);
    expect(texts({ clocks: [clock("2026-11-03", "16:32")] })).toEqual(["fix: 8 h on the clock and nothing on jobs (8:02 to 16:32, 30 min break)."]);
    expect(texts({ today: "2026-11-04", clocks: [clock("2026-11-03", null)], ...day("2026-11-03", 6), members: [{ ...kit, workDays: [] }] })).toEqual(["look: Clocked in at 8:02 and never out."]);
    expect(texts({ clocks: [clock("2026-11-03", null)], members: [{ ...kit, workDays: [] }] })).toEqual([]);
  });
  it("does not expect odd jobs people on any day", () => {
    expect(kinds({ members: [{ ...kit, oddJobs: true }] })).toEqual([]);
  });
  it("finds days not submitted, changed after submitting, and over 10 hours", () => {
    const members = [{ ...kit, workDays: [] }];
    expect(kinds({ members, entries: [entry("2026-11-03", 7)] })).toEqual(["open 2026-11-03"]);
    expect(kinds({ members, entries: [entry("2026-11-03", 7)], days: [submitted("2026-11-03", 6)] })).toEqual(["changed 2026-11-03"]);
    expect(kinds({ members, entries: [entry("2026-11-03", 7), entry("2026-11-03", 3.5)], days: [submitted("2026-11-03", 10.5)] })).toEqual(["long 2026-11-03"]);
  });
  it("finds hours changed on a later day, once a day", () => {
    const event = (id: string, at: string, action = "changed") => ({
      id, memberId: "kit", memberName: "Kit", taskId: "job", taskTitle: "Job", date: "2026-11-03", action: action as "changed",
      oldHours: 6, newHours: 7, byId: "kit", byName: "Kit", at,
    });
    const base = { members: [{ ...kit, workDays: [] }], entries: [entry("2026-11-03", 7)], days: [submitted("2026-11-03", 7)] };
    expect(kinds({ ...base, history: [event("a", "2026-11-03T06:00:00Z")] })).toEqual([]);
    expect(kinds({ ...base, history: [event("a", "2026-11-03T21:00:00Z"), event("b", "2026-11-04T21:00:00Z")] })).toEqual(["late 2026-11-03"]);
    // Filling in yesterday is normal; days later is worth a look.
    expect(kinds({ ...base, history: [event("a", "2026-11-04T06:00:00Z", "added")] })).toEqual([]);
    expect(kinds({ ...base, history: [event("a", "2026-11-09T06:00:00Z", "added")] })).toEqual(["late 2026-11-03"]);
  });
  it("finds hours without a category or type, and ones that look filed wrong", () => {
    const base = { members: [{ ...kit, workDays: [] }], days: [submitted("2026-11-03", 7)] };
    expect(kinds({ ...base, entries: [entry("2026-11-03", 7, { category: "" })] })).toEqual(["category 2026-11-03"]);
    expect(kinds({ ...base, entries: [entry("2026-11-03", 7, { activity: "" })] })).toEqual(["type 2026-11-03"]);
    const wrong = run({ ...base, entries: [entry("2026-11-03", 7, { category: "Orchards" })] });
    expect(wrong).toEqual([expect.objectContaining({ kind: "filed", level: "look", text: expect.stringContaining("Gullies & Natives") })]);
  });
  it("finds leave and work on one day", () => {
    expect(kinds({ members: [{ ...kit, workDays: [] }], entries: [entry("2026-11-03", 7)], days: [submitted("2026-11-03", 7)], leave: [{ memberId: "kit", date: "2026-11-03", kind: "sick", hours: 8 }] }))
      .toEqual(["leave 2026-11-03"]);
  });
});
