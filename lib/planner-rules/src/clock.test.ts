import { describe, expect, it } from "vitest";
import {
  aucklandTime, breakFor, clockGap, clockProblem, clockSpan, quarterHours, shareHours, spanText, suggestDay, timedMinutes, workedMinutes,
} from "./clock";

describe("the clock", () => {
  it("gives the time on the farm", () => {
    expect(aucklandTime(new Date("2027-01-04T19:02:59Z"))).toBe("08:02");
    expect(aucklandTime(new Date("2027-01-04T11:00:00Z"))).toBe("00:00");
  });

  it("takes the break off the time between start and finish", () => {
    expect(workedMinutes({ start: "08:02", finish: "16:32", breakMinutes: 30 })).toBe(480);
    expect(workedMinutes({ start: "08:00", finish: null, breakMinutes: 0 })).toBeNull();
    expect(clockSpan("08:00", "07:00")).toBeNull();
  });

  it("offers a half hour break only for more than four hours", () => {
    expect(breakFor(240)).toBe(0);
    expect(breakFor(241)).toBe(30);
  });

  it("refuses times that can't be right", () => {
    expect(clockProblem({ start: "8:00", finish: null, breakMinutes: 0 })).toBe("Give the start as a time, such as 08:00.");
    expect(clockProblem({ start: "08:00", finish: "25:00", breakMinutes: 0 })).toBe("Give the finish as a time, such as 16:30.");
    expect(clockProblem({ start: "08:00", finish: "08:00", breakMinutes: 0 })).toBe("The finish has to be after the start.");
    expect(clockProblem({ start: "08:00", finish: "09:00", breakMinutes: 60 })).toBe("The break is as long as the day.");
    expect(clockProblem({ start: "04:00", finish: "21:00", breakMinutes: 30 })).toBe("That is more than 16 hours of work. Check the times.");
    expect(clockProblem({ start: "08:00", finish: null, breakMinutes: 0 })).toBeNull();
    expect(clockProblem({ start: "08:00", finish: "16:30", breakMinutes: 30 })).toBeNull();
  });

  it("rounds to quarter hours", () => {
    expect(quarterHours(487)).toBe(8);
    expect(quarterHours(488)).toBe(8.25);
  });

  it("writes a span the way people say it", () => {
    expect(spanText({ start: "08:02", finish: "16:32", breakMinutes: 30 })).toBe("8:02 to 16:32, 30 min break");
    expect(spanText({ start: "08:02", finish: "11:00", breakMinutes: 0 })).toBe("8:02 to 11:00, no break");
    expect(spanText({ start: "08:02", finish: null, breakMinutes: 0 })).toBe("in at 8:02");
  });
});

describe("time on each job, from I'm on it", () => {
  const times = [
    { taskId: "a", start: "07:50", finish: "10:00" },
    { taskId: "b", start: "10:00", finish: "11:30" },
    { taskId: "a", start: "11:30", finish: null },
  ];
  it("adds up per job and stays inside the day", () => {
    expect(timedMinutes(times, { start: "08:00", finish: "12:00" })).toEqual({ a: 150, b: 90 });
  });
  it("leaves out a job left on with no finish known", () => {
    expect(timedMinutes(times, { start: "08:00", finish: null })).toEqual({ a: 120, b: 90 });
  });
});

describe("sharing the day out over the jobs", () => {
  const job = (id: string, more: Partial<Parameters<typeof shareHours>[1][number]> = {}) => ({ id, fixed: null, timed: 0, estimate: null, ...more });

  it("gives one job the whole day", () => {
    expect(shareHours(8, [job("a")])).toEqual({ a: 8 });
  });
  it("follows the estimates when nothing was timed", () => {
    expect(shareHours(8, [job("a", { estimate: 6 }), job("b", { estimate: 2 })])).toEqual({ a: 6, b: 2 });
    expect(shareHours(4, [job("a", { estimate: 6 }), job("b", { estimate: 2 })])).toEqual({ a: 3, b: 1 });
  });
  it("counts a job with no estimate as an average one", () => {
    expect(shareHours(6, [job("a", { estimate: 2 }), job("b")])).toEqual({ a: 3, b: 3 });
  });
  it("keeps hours that are filled in and shares out the rest", () => {
    expect(shareHours(8, [job("a", { fixed: 3 }), job("b", { estimate: 1 }), job("c", { estimate: 1 })])).toEqual({ a: 3, b: 2.5, c: 2.5 });
    expect(shareHours(8, [job("a", { fixed: 0 }), job("b")])).toEqual({ a: 0, b: 8 });
  });
  it("uses the timed hours first and puts what is left on the untimed jobs", () => {
    expect(shareHours(8, [job("a", { timed: 185 }), job("b", { estimate: 4 })])).toEqual({ a: 3, b: 5 });
  });
  it("leaves time next to the timed jobs open for small jobs, and rounds a quarter hour away", () => {
    const jobs = [job("a", { timed: 240 }), job("b", { timed: 210 })];
    expect(shareHours(8, jobs)).toEqual({ a: 4, b: 3.5 });
    expect(shareHours(7.75, jobs)).toEqual({ a: 4.25, b: 3.5 });
  });
  it("shares all of it over the timed jobs when asked", () => {
    expect(shareHours(8, [job("a", { timed: 180 }), job("b", { timed: 60 })], true)).toEqual({ a: 6, b: 2 });
  });
  it("shrinks timed hours that add up to more than the day", () => {
    expect(shareHours(4, [job("a", { timed: 360 }), job("b", { timed: 120 }), job("c", { estimate: 3 })])).toEqual({ a: 3, b: 1, c: 0 });
  });
  it("always adds up to the day in quarter hours", () => {
    const shared = shareHours(7.75, [job("a", { estimate: 1 }), job("b", { estimate: 1 }), job("c", { estimate: 1 })]);
    expect(Object.values(shared).reduce((sum, hours) => sum + hours, 0)).toBe(7.75);
    expect(Object.values(shared).every((hours) => Number.isInteger(hours * 4))).toBe(true);
  });
  it("gives nothing when the filled in hours are already the day, or more", () => {
    expect(shareHours(4, [job("a", { fixed: 5 }), job("b")])).toEqual({ a: 5, b: 0 });
  });
});

it("says how far the clock and the jobs are apart", () => {
  const day = { start: "08:00", finish: "16:30", breakMinutes: 30 };
  expect(clockGap(day, 8)).toBe(0);
  expect(clockGap({ ...day, start: "08:06" }, 8)).toBe(0);
  expect(clockGap(day, 6)).toBe(2);
  expect(clockGap(day, 9)).toBe(-1);
  expect(clockGap({ ...day, finish: null }, 6)).toBeNull();
});

describe("a day filled in afterwards", () => {
  it("starts with the first job timed and ends with the last", () => {
    expect(suggestDay({ times: [{ taskId: "a", start: "07:45", finish: "10:00" }, { taskId: "b", start: "10:00", finish: "15:10" }], start: null, now: null })).toEqual({ start: "07:45", finish: "15:10" });
  });
  it("keeps the clocked start, and takes now for today", () => {
    expect(suggestDay({ times: [], start: "08:02", now: "16:31" })).toEqual({ start: "08:02", finish: "16:31" });
  });
  it("falls back on a usual day", () => {
    expect(suggestDay({ times: [], start: null, now: null })).toEqual({ start: "08:00", finish: "16:30" });
    expect(suggestDay({ times: [], start: "09:00", now: null })).toEqual({ start: "09:00", finish: "17:30" });
    expect(suggestDay({ times: [], start: null, now: "07:10" })).toEqual({ start: "07:10", finish: "07:10" });
  });
});
