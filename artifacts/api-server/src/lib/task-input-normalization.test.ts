import { describe, expect, it } from "vitest";
import { normalizeCalendarStart, normalizeScheduledDates, normalizeSheetTaskInput } from "./task-input-normalization";

describe("normalizeSheetTaskInput", () => {
  it("preserves existing GPS metadata on unrelated partial updates", () => {
    expect(normalizeSheetTaskInput({ task: "Prune pears", done: true })).toEqual({
      task: "Prune pears",
      done: true,
    });
    expect(normalizeSheetTaskInput({ task: "Prune pears", month: "2026-09" })).toEqual({
      task: "Prune pears",
      month: "2026-09",
    });
  });

  it("keeps a supplied capture timestamp and turns an explicit null into a sheet clear", () => {
    expect(normalizeSheetTaskInput({ task: "Prune pears", locationCapturedAt: "2026-08-23T09:00:00.000Z" })).toEqual({
      task: "Prune pears",
      locationCapturedAt: "2026-08-23T09:00:00.000Z",
    });
    expect(normalizeSheetTaskInput({ task: "Prune pears", locationCapturedAt: null })).toEqual({
      task: "Prune pears",
      locationCapturedAt: "",
    });
  });

  it("preserves valid all-day dates, canonicalizes instants, and rejects invalid values", () => {
    expect(normalizeSheetTaskInput({ task: "Check traps", calendarStart: "2026-04-05T09:30:00+12:00", repeatWeekly: true }))
      .toMatchObject({ calendarStart: "2026-04-04T21:30:00.000Z", recurrence: "weekly", repeatWeekly: true });
    expect(normalizeSheetTaskInput({ task: "Crew Plan audit", calendarStart: "2026-04-05" }))
      .toMatchObject({ calendarStart: "2026-04-05" });
    expect(normalizeCalendarStart("")).toBe("");
    expect(normalizeCalendarStart(" 2026-04-05 ")).toBe("2026-04-05");
    expect(() => normalizeCalendarStart("2026-02-30")).toThrow(/valid ISO date/);
    expect(() => normalizeCalendarStart("2026-04-05T09:30")).toThrow(/valid ISO date/);
    expect(() => normalizeCalendarStart("2026-02-30T09:30:00Z")).toThrow(/valid ISO date/);
    expect(() => normalizeSheetTaskInput({ task: "Check traps", calendarStart: "", repeatWeekly: true })).toThrow(/Weekly tasks require/);
    expect(() => normalizeSheetTaskInput({ task: "Check traps", calendarStart: "", recurrence: "monthly" })).toThrow(/Recurring tasks require/);
  });

  it("normalizes every recurrence value while retaining the weekly compatibility field", () => {
    for (const recurrence of ["none", "weekly", "biweekly", "every4weeks", "monthly", "quarterly", "halfyearly", "yearly"] as const) {
      expect(normalizeSheetTaskInput({ task: "Routine", calendarStart: recurrence === "none" ? "" : "2026-09-14", recurrence }))
        .toMatchObject({ recurrence, repeatWeekly: recurrence === "weekly" });
    }
  });

  it("does not let legacy false invent a canonical recurrence during partial updates", () => {
    expect(normalizeSheetTaskInput({ task: "Routine", repeatWeekly: false }))
      .toEqual({ task: "Routine", repeatWeekly: false });
  });

  it("canonicalizes linked Auckland dates and uses the first as the legacy anchor", () => {
    expect(normalizeSheetTaskInput({
      task: "Harvest block",
      calendarStart: "2026-09-30",
      scheduledDates: ["2026-10-03", "2026-10-01", "2026-10-03"],
    })).toMatchObject({
      calendarStart: "2026-10-01",
      scheduledDates: ["2026-10-01", "2026-10-03"],
    });
    expect(normalizeSheetTaskInput({ task: "Unschedule", calendarStart: "2026-10-01", scheduledDates: [] }))
      .toMatchObject({ calendarStart: "", scheduledDates: [] });
    expect(() => normalizeScheduledDates(["2026-02-30"])).toThrow(/Scheduled dates/);
  });

  it("preserves a primary timestamp when its Auckland day remains scheduled", () => {
    expect(normalizeSheetTaskInput({
      task: "Timed harvest",
      calendarStart: "2026-08-30T09:00:00.000Z",
      scheduledDates: ["2026-08-30", "2026-09-01"],
    })).toMatchObject({
      calendarStart: "2026-08-30T09:00:00.000Z",
      scheduledDates: ["2026-08-30", "2026-09-01"],
    });
  });
});
describe("partial edits of repeating tasks", () => {
  it("accepts an edit that carries the recurrence but not the dates", async () => {
    const { normalizeSheetTaskInput } = await import("./task-input-normalization");
    expect(() => normalizeSheetTaskInput({ task: "Reply yurt emails", done: true, recurrence: "weekly" as const, repeatWeekly: true })).not.toThrow();
  });
  it("still rejects clearing the date of a weekly task", async () => {
    const { normalizeSheetTaskInput } = await import("./task-input-normalization");
    expect(() => normalizeSheetTaskInput({ task: "Reply yurt emails", calendarStart: "", scheduledDates: [], recurrence: "weekly" as const }))
      .toThrow("Weekly tasks require a scheduled calendar start.");
  });
});

describe("planner fields", () => {
  it("rounds hours to a quarter and keeps null", () => {
    expect(normalizeSheetTaskInput({ task: "Mulch", estimatedHours: 2.6 }).estimatedHours).toBe(2.5);
    expect(normalizeSheetTaskInput({ task: "Mulch", estimatedHours: 0.3 }).estimatedHours).toBe(0.25);
    expect(normalizeSheetTaskInput({ task: "Mulch", estimatedHours: 24 }).estimatedHours).toBe(24);
    expect(normalizeSheetTaskInput({ task: "Mulch", estimatedHours: null }).estimatedHours).toBeNull();
    expect("estimatedHours" in normalizeSheetTaskInput({ task: "Mulch" })).toBe(false);
  });

  it("refuses hours outside 0.25 to 24", () => {
    for (const hours of [0, -1, 0.1, 24.5, Number.NaN]) {
      expect(() => normalizeSheetTaskInput({ task: "Mulch", estimatedHours: hours })).toThrow("Hours must be between 0.25 and 24.");
    }
  });

  it("trims the do-by date and allows empty", () => {
    expect(normalizeSheetTaskInput({ task: "Mulch", doBy: " 2027-02-28 " }).doBy).toBe("2027-02-28");
    expect(normalizeSheetTaskInput({ task: "Mulch", doBy: "" }).doBy).toBe("");
  });

  it("refuses a do-by that is not a date", () => {
    for (const doBy of ["next week", "2027-02-30", "28/02/2027"]) {
      expect(() => normalizeSheetTaskInput({ task: "Mulch", doBy })).toThrow("Do-by must be a date.");
    }
  });

  it("refuses an unknown weather need", () => {
    expect(normalizeSheetTaskInput({ task: "Spray", weatherNeed: "calm" }).weatherNeed).toBe("calm");
    expect(() => normalizeSheetTaskInput({ task: "Spray", weatherNeed: "windy" as never }))
      .toThrow("Weather need must be dry, calm, evening or none.");
  });
});

describe("place ids", () => {
  it("drops blanks and repeats and keeps the order picked", () => {
    expect(normalizeSheetTaskInput({ task: "x", placeIds: [" p2 ", "p1", "p2", ""] }).placeIds).toEqual(["p2", "p1"]);
  });

  it("allows at most 10 places on a job", () => {
    const placeIds = Array.from({ length: 11 }, (_, index) => `p${index}`);
    expect(() => normalizeSheetTaskInput({ task: "x", placeIds })).toThrow("A job can have at most 10 places.");
  });

  it("leaves place ids out when not sent", () => {
    expect("placeIds" in normalizeSheetTaskInput({ task: "x" })).toBe(false);
  });
});

describe("spray mix", () => {
  it("drops blank lines and gives each line an id", () => {
    const result = normalizeSheetTaskInput({
      task: "Spray",
      mix: [
        { id: "", productId: "", name: " Borozinc ", amount: 0.5, unit: "L" },
        { id: "x", productId: "", name: "  ", amount: 1, unit: "L" },
      ],
    });
    expect(result.mix).toHaveLength(1);
    expect(result.mix?.[0]).toMatchObject({ name: "Borozinc", amount: 0.5, unit: "L" });
    expect(result.mix?.[0].id).not.toBe("");
  });

  it("leaves the mix out when the edit does not send it", () => {
    expect(normalizeSheetTaskInput({ task: "Spray" })).not.toHaveProperty("mix");
  });
});
