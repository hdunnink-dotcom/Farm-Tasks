import { describe, expect, it } from "vitest";
import { checkWorkerMove } from "./move-rules";
import { aucklandDate, dayLoads, moveWarnings, sortDay, taskDays, type PlanTask } from "./plan-days";

function job(over: Partial<PlanTask> & { id: string }): PlanTask {
  return {
    task: over.id,
    source: "Manual",
    scheduledDates: [],
    calendarStart: "",
    assigneeIds: ["m1"],
    estimatedHours: null,
    ...over,
  };
}

describe("aucklandDate", () => {
  it("follows Auckland time near midnight, not UTC", () => {
    expect(aucklandDate(new Date("2026-12-17T10:30:00Z"))).toBe("2026-12-17"); // 23:30 NZDT
    expect(aucklandDate(new Date("2026-12-17T11:30:00Z"))).toBe("2026-12-18"); // 00:30 NZDT
  });
});

describe("taskDays", () => {
  it("uses scheduled dates, else the calendar start day", () => {
    expect(taskDays({ scheduledDates: ["2026-12-18", "2026-12-16"], calendarStart: "" })).toEqual(["2026-12-16", "2026-12-18"]);
    expect(taskDays({ scheduledDates: [], calendarStart: "2026-12-18T13:00" })).toEqual(["2026-12-18"]);
    expect(taskDays({ scheduledDates: [], calendarStart: "" })).toEqual([]);
  });
});

describe("sortDay", () => {
  const day = "2026-12-17";
  it("puts explicit order first, then time, then title", () => {
    const sorted = sortDay(day, [
      job({ id: "late", calendarStart: "2026-12-17T15:00" }),
      job({ id: "second", dayOrder: { [day]: 2 } }),
      job({ id: "untimed" }),
      job({ id: "first", dayOrder: { [day]: 1 } }),
      job({ id: "early", calendarStart: "2026-12-17T08:00" }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(["first", "second", "early", "late", "untimed"]);
  });

  it("ignores an order set for another day", () => {
    const sorted = sortDay(day, [
      job({ id: "b", calendarStart: "2026-12-17T08:00" }),
      job({ id: "a", dayOrder: { "2026-12-18": 1 } }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(["b", "a"]);
  });
});

describe("dayLoads", () => {
  it("adds hours per person and counts jobs with no estimate as unknown", () => {
    const loads = dayLoads("2026-12-17", [
      job({ id: "a", scheduledDates: ["2026-12-17"], estimatedHours: 3 }),
      job({ id: "b", scheduledDates: ["2026-12-17"], estimatedHours: null }),
      job({ id: "c", scheduledDates: ["2026-12-18"], estimatedHours: 5 }),
    ]);
    expect(loads).toEqual({ m1: { hours: 3, unknown: 1 } });
  });
});

describe("moveWarnings", () => {
  const today = "2026-12-16";
  const ctx = { today, tasks: [] as PlanTask[], rainyDays: [] as string[], workDays: [2, 3, 4] };
  const kinds = (task: PlanTask, to: string, more = {}) => moveWarnings(task, to, { ...ctx, ...more }).map((w) => w.kind);

  it("warns about rain only for dry or calm jobs", () => {
    expect(kinds(job({ id: "a", weatherNeed: "dry" }), "2026-12-17", { rainyDays: ["2026-12-17"] })).toContain("rain");
    expect(kinds(job({ id: "a", weatherNeed: "" }), "2026-12-17", { rainyDays: ["2026-12-17"] })).not.toContain("rain");
  });

  it("warns when a person would pass 8 hours", () => {
    const other = job({ id: "o", scheduledDates: ["2026-12-17"], estimatedHours: 6 });
    const warnings = moveWarnings(job({ id: "a", estimatedHours: 3 }), "2026-12-17", { ...ctx, tasks: [other], names: { m1: "Kit" } });
    expect(warnings.find((w) => w.kind === "full")?.text).toBe("Kit over 8 h (9 h)");
  });

  it("does not count the job itself twice", () => {
    const self = job({ id: "a", scheduledDates: ["2026-12-17"], estimatedHours: 5 });
    expect(kinds(self, "2026-12-17", { tasks: [self] })).not.toContain("full");
  });

  it("marks Monday and the weekend as extra days", () => {
    expect(kinds(job({ id: "a" }), "2026-12-21")).toContain("extraDay"); // Monday
    expect(kinds(job({ id: "a" }), "2026-12-19")).toContain("extraDay"); // Saturday
    expect(kinds(job({ id: "a" }), "2026-12-17")).not.toContain("extraDay"); // Thursday
  });

  it("uses the work days of the people on the job", () => {
    const mondays = { workDaysFor: (id: string) => (id === "m1" ? [1] : [2, 3, 4]) };
    expect(kinds(job({ id: "a" }), "2026-12-21", mondays)).not.toContain("extraDay"); // Monday, m1 works it
    expect(kinds(job({ id: "a" }), "2026-12-17", mondays)).toContain("extraDay"); // Thursday, m1 does not
    expect(kinds(job({ id: "a", assigneeIds: ["m1", "m2"] }), "2026-12-17", mondays)).not.toContain("extraDay"); // m2 does
    expect(kinds(job({ id: "a", assigneeIds: [] }), "2026-12-21", mondays)).toContain("extraDay"); // nobody: Tue to Thu
  });

  it("uses the server's wording for blocked moves", () => {
    const text = (task: PlanTask, to: string) => moveWarnings(task, to, ctx).map((w) => w.text);
    expect(text(job({ id: "a", doBy: "2026-12-17" }), "2026-12-18")).toContain("This job must be done by 2026-12-17.");
    expect(text(job({ id: "a", fixedDate: true }), "2026-12-17")).toContain("This job has a fixed date. Ask Harnold to move it.");
    expect(text(job({ id: "b", source: "Google Calendar" }), "2026-12-17")).not.toContain("This job has a fixed date. Ask Harnold to move it.");
    expect(text(job({ id: "a", reviewStatus: "pending" }), "2026-12-17")).toContain("Harnold has to check this job before it can move.");
    expect(text(job({ id: "a" }), "2026-12-15")).toContain("Pick today or a later day.");
  });
});

describe("linked days", () => {
  it("lets a worker move one of two linked days", () => {
    const result = checkWorkerMove({ source: "Manual" }, ["2026-12-16", "2026-12-17"], ["2026-12-16", "2026-12-18"], "2026-12-16");
    expect(result).toEqual({ ok: true, changed: true });
  });
});
