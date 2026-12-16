import { describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({
  db: { select: vi.fn() },
  farmAttachments: {},
  farmTaskCompletionEvents: {},
  farmTaskMoves: {},
  farmTaskMutationReceipts: {},
  farmTaskSheetOutbox: {},
  farmTaskStorageState: {},
  farmTasks: {},
}));

import { taskFromRow, taskRowValues } from "./task-repository";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1", group: "Planting", task: "Hand release", done: false, urgency: "Medium", month: "", location: "",
    latitude: null, longitude: null, locationCapturedAt: "", atlasLink: "", notes: "", link: "", subtasks: [], attachmentIds: [],
    source: "Manual", calendarEventId: "", calendarRecurringEventId: "", calendarStart: "", scheduledDates: [], calendarUpdated: "",
    assigneeId: "", assigneeName: "", assigneeIds: [], assigneeNames: [], recurrence: "none", repeatWeekly: false,
    reviewStatus: "approved", submittedById: "", submittedByName: "", reviewNote: "", reviewedAt: "",
    doBy: "", estimatedHours: null, fixedDate: false, weatherNeed: "",
    updatedAt: new Date("2026-12-16T08:00:00Z"), createdAt: new Date("2026-12-16T08:00:00Z"),
    ...overrides,
  } as never;
}

describe("flexible planner fields", () => {
  it("reads estimated hours as a number and keeps null", () => {
    expect(taskFromRow(row({ estimatedHours: "2.5" })).estimatedHours).toBe(2.5);
    expect(taskFromRow(row()).estimatedHours).toBeNull();
  });

  it("reads do-by, fixed date and weather need", () => {
    const task = taskFromRow(row({ doBy: "2027-01-14", fixedDate: true, weatherNeed: "dry" }));
    expect(task).toMatchObject({ doBy: "2027-01-14", fixedDate: true, weatherNeed: "dry" });
  });

  it("writes the new fields", () => {
    const values = taskRowValues({ task: "x", doBy: "2027-01-14", estimatedHours: 3, fixedDate: true, weatherNeed: "dry" }, "id1");
    expect(values).toMatchObject({ doBy: "2027-01-14", estimatedHours: "3", fixedDate: true, weatherNeed: "dry" });
  });

  it("defaults the new fields", () => {
    expect(taskRowValues({ task: "x" }, "id1")).toMatchObject({ doBy: "", estimatedHours: null, fixedDate: false, weatherNeed: "" });
  });

  it("keeps existing values when an update leaves them out", () => {
    const current = taskFromRow(row({ doBy: "2027-01-14", estimatedHours: "4", fixedDate: true, weatherNeed: "calm" }));
    expect(taskRowValues({ task: "x", notes: "n" }, "t1", current))
      .toMatchObject({ doBy: "2027-01-14", estimatedHours: "4", fixedDate: true, weatherNeed: "calm" });
  });
});

describe("day order", () => {
  it("reads the order and defaults to none", () => {
    expect(taskFromRow(row({ dayOrder: { "2026-12-17": 2 } })).dayOrder).toEqual({ "2026-12-17": 2 });
    expect(taskFromRow(row({ dayOrder: undefined })).dayOrder).toEqual({});
  });

  it("drops the order for a day the job has moved off", () => {
    const current = taskFromRow(row({ scheduledDates: ["2026-12-17", "2026-12-18"], dayOrder: { "2026-12-17": 2, "2026-12-18": 1 } }));
    expect(taskRowValues({ task: "x", scheduledDates: ["2026-12-18", "2026-12-22"] }, "t1", current).dayOrder)
      .toEqual({ "2026-12-18": 1 });
  });
});

describe("place ids", () => {
  it("reads and writes the places on a job", () => {
    expect(taskFromRow(row({ placeIds: ["p1"] })).placeIds).toEqual(["p1"]);
    expect(taskFromRow(row({ placeIds: undefined })).placeIds).toEqual([]);
    expect(taskRowValues({ task: "x", placeIds: ["p2"] }, "id1").placeIds).toEqual(["p2"]);
  });
});
