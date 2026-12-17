import { describe, expect, it } from "vitest";
import { checkWorkerMove, sameDates, type MoveRuleTask } from "./move-rules";

const TODAY = "2026-12-16";
const base: MoveRuleTask = {
  fixedDate: false,
  source: "Manual",
  doBy: "",
  recurrence: "none",
  reviewStatus: "approved",
};
const FIXED = "This job has a fixed date. Ask Harnold to move it.";

describe("sameDates", () => {
  it("ignores order and repeats", () => {
    expect(sameDates(["2026-12-17", "2026-12-16"], ["2026-12-16", "2026-12-17", "2026-12-17"])).toBe(true);
    expect(sameDates(["2026-12-16"], ["2026-12-17"])).toBe(false);
  });
});

describe("checkWorkerMove", () => {
  it("treats the same dates in a different order as no move", () => {
    expect(checkWorkerMove({ ...base, fixedDate: true }, ["2026-12-17", "2026-12-18"], ["2026-12-18", "2026-12-17"], TODAY))
      .toEqual({ ok: true, changed: false });
  });

  it("refuses a fixed date job", () => {
    expect(checkWorkerMove({ ...base, fixedDate: true }, ["2026-12-17"], ["2026-12-18"], TODAY))
      .toEqual({ ok: false, status: 403, error: FIXED });
  });

  it("lets crew move a job that came from the calendar, now the link is off", () => {
    expect(checkWorkerMove({ ...base, source: "Google Calendar" }, ["2026-12-17"], ["2026-12-18"], TODAY))
      .toEqual({ ok: true, changed: true });
  });

  it("refuses a job Harnold has not checked", () => {
    expect(checkWorkerMove({ ...base, reviewStatus: "pending" }, ["2026-12-17"], ["2026-12-18"], TODAY))
      .toEqual({ ok: false, status: 403, error: "Harnold has to check this job before it can move." });
  });

  it("refuses a change in the number of days", () => {
    expect(checkWorkerMove(base, ["2026-12-17", "2026-12-18"], ["2026-12-17", "2026-12-18", "2026-12-21"], TODAY))
      .toEqual({ ok: false, status: 403, error: "Ask Harnold to add or remove days." });
  });

  it("refuses a day in the past", () => {
    expect(checkWorkerMove(base, ["2026-12-17"], ["2026-12-15"], TODAY))
      .toEqual({ ok: false, status: 400, error: "Pick today or a later day." });
  });

  it("refuses a day after the do-by date", () => {
    expect(checkWorkerMove({ ...base, doBy: "2026-12-23" }, ["2026-12-17"], ["2026-12-24"], TODAY))
      .toEqual({ ok: false, status: 400, error: "This job must be done by 2026-12-23." });
  });

  it("allows the do-by date itself", () => {
    expect(checkWorkerMove({ ...base, doBy: "2026-12-23" }, ["2026-12-17"], ["2026-12-23"], TODAY))
      .toEqual({ ok: true, changed: true });
  });

  it("allows moving one weekly occurrence", () => {
    expect(checkWorkerMove({ ...base, recurrence: "weekly" }, ["2026-12-17"], ["2026-12-18"], TODAY))
      .toEqual({ ok: true, changed: true });
  });

  it("allows any later day when there is no do-by", () => {
    expect(checkWorkerMove(base, ["2026-12-17"], ["2027-03-01"], TODAY))
      .toEqual({ ok: true, changed: true });
  });

  it("lets a worker put an unplanned job on a day", () => {
    expect(checkWorkerMove(base, [], ["2026-12-17"], TODAY)).toEqual({ ok: true, changed: true });
    expect(checkWorkerMove({ ...base, doBy: "2026-12-16" }, [], ["2026-12-17"], TODAY))
      .toEqual({ ok: false, status: 400, error: "This job must be done by 2026-12-16." });
  });

  it("refuses taking a job off all its days", () => {
    expect(checkWorkerMove(base, ["2026-12-17"], [], TODAY))
      .toEqual({ ok: false, status: 403, error: "Ask Harnold to add or remove days." });
  });

  it("allows today", () => {
    expect(checkWorkerMove(base, ["2026-12-17"], [TODAY], TODAY)).toEqual({ ok: true, changed: true });
  });

  it("treats missing fields from older rows as a plain manual job", () => {
    expect(checkWorkerMove({ source: "Manual" }, ["2026-12-17"], ["2026-12-18"], TODAY))
      .toEqual({ ok: true, changed: true });
  });
});
