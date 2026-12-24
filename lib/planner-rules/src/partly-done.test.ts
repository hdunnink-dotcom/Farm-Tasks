import { describe, expect, it } from "vitest";
import { checkPartlyDone, nextWorkDay, partlyDoneChoice, partlyDoneDays, type PartlyDoneTask } from "./partly-done";
import { DEFAULT_WORK_DAYS } from "./plan-days";

const TODAY = "2026-12-17"; // Thursday
const job = (over: Partial<PartlyDoneTask> = {}): PartlyDoneTask => ({
  source: "Manual", fixedDate: false, doBy: "", recurrence: "none", reviewStatus: "approved",
  scheduledDates: [TODAY], calendarStart: TODAY, ...over,
});

describe("nextWorkDay", () => {
  it("finds the next work day after today", () => {
    expect(DEFAULT_WORK_DAYS).toEqual([2, 3, 4]);
    expect(nextWorkDay(TODAY, [2, 3, 4])).toBe("2026-12-22");
    expect(nextWorkDay(TODAY, [1])).toBe("2026-12-21");
  });

  it("gives none past the do by date", () => {
    expect(nextWorkDay(TODAY, [2, 3, 4], "2026-12-21")).toBeNull();
    expect(nextWorkDay(TODAY, [2, 3, 4], "2026-12-22")).toBe("2026-12-22");
  });
});

describe("partlyDoneDays", () => {
  it("drops past days and today, keeps later days and adds the carry-on day", () => {
    expect(partlyDoneDays(["2026-12-15", TODAY, "2026-12-23"], TODAY, "2026-12-22")).toEqual(["2026-12-22", "2026-12-23"]);
    expect(partlyDoneDays([TODAY, "2026-12-23"], TODAY, "2026-12-23")).toEqual(["2026-12-23"]);
  });

  it("moves the first day of a job that was started early", () => {
    expect(partlyDoneDays(["2026-12-23"], TODAY, "2026-12-22")).toEqual(["2026-12-22"]);
    expect(partlyDoneDays(["2026-12-29", "2026-12-23"], TODAY, "2026-12-24")).toEqual(["2026-12-24", "2026-12-29"]);
    expect(partlyDoneDays([], TODAY, "2026-12-22")).toEqual(["2026-12-22"]);
  });
});

describe("partlyDoneChoice", () => {
  it("carries on to a later day the job already has", () => {
    expect(partlyDoneChoice(job({ scheduledDates: [TODAY, "2026-12-23"] }), TODAY, [2, 3, 4])).toEqual({ planned: "2026-12-23" });
  });

  it("offers the next work day, or none before the do by date", () => {
    expect(partlyDoneChoice(job(), TODAY, [2, 3, 4])).toEqual({ next: "2026-12-22" });
    expect(partlyDoneChoice(job({ doBy: "2026-12-18" }), TODAY, [2, 3, 4])).toEqual({ none: true });
  });

  it("leaves sprays, fixed, repeating and unchecked jobs with Harnold", () => {
    expect(partlyDoneChoice(job({ mix: [{}] }), TODAY, [2, 3, 4])).toEqual({ blocked: "Sprays stay with Harnold so the spray days stay right." });
    expect(partlyDoneChoice(job({ fixedDate: true }), TODAY, [2, 3, 4])).toEqual({ blocked: "This job has a fixed date." });
    expect(partlyDoneChoice(job({ reviewStatus: "pending" }), TODAY, [2, 3, 4])).toEqual({ blocked: "Harnold has to check this job first." });
    expect(partlyDoneChoice(job({ recurrence: "weekly" }), TODAY, [2, 3, 4])).toEqual({ blocked: "This job repeats." });
    expect(partlyDoneChoice(job({ repeatWeekly: true }), TODAY, [2, 3, 4])).toEqual({ blocked: "This job repeats." });
  });
});

describe("checkPartlyDone", () => {
  it("gives the job's new days", () => {
    expect(checkPartlyDone(job({ scheduledDates: ["2026-12-15", TODAY] }), TODAY, "2026-12-22")).toEqual({ ok: true, toDates: ["2026-12-22"] });
  });

  it("refuses a past day, a day after the do by date, and a blocked job", () => {
    expect(checkPartlyDone(job(), TODAY, "2026-12-16")).toEqual({ ok: false, status: 400, error: "Pick today or a later day." });
    expect(checkPartlyDone(job({ doBy: "2026-12-20" }), TODAY, "2026-12-22")).toEqual({ ok: false, status: 400, error: "This job must be done by 2026-12-20." });
    expect(checkPartlyDone(job({ fixedDate: true }), TODAY, "2026-12-22")).toEqual({ ok: false, status: 403, error: "This job has a fixed date." });
  });
});
