import { describe, expect, it } from "vitest";
import { aucklandHour, dayState, isCheckDay, isReminderTime } from "./day-check";

describe("day check", () => {
  it("knows an open, submitted and changed day", () => {
    expect(dayState(6, null)).toBe("open");
    expect(dayState(0, undefined)).toBe("open");
    expect(dayState(6.25, 6.25)).toBe("submitted");
    expect(dayState(0, 0)).toBe("submitted");
    expect(dayState(7, 6)).toBe("changed");
  });

  it("expects work days, and for odd jobs people only days with a job", () => {
    const crew = { workDays: [2, 3, 4] };
    expect(isCheckDay(crew, "2026-12-15", false)).toBe(true); // Tuesday
    expect(isCheckDay(crew, "2026-12-18", true)).toBe(false); // Friday
    expect(isCheckDay({ workDays: [2, 3, 4], oddJobs: true }, "2026-12-15", false)).toBe(false);
    expect(isCheckDay({ workDays: [2, 3, 4], oddJobs: true }, "2026-12-18", true)).toBe(true);
  });

  it("reminds from 6 pm to 9 pm in Auckland, summer and winter", () => {
    expect(aucklandHour(new Date("2026-12-15T05:00:00Z"))).toBe(18);
    expect(isReminderTime(new Date("2026-12-15T04:59:00Z"))).toBe(false);
    expect(isReminderTime(new Date("2026-12-15T05:00:00Z"))).toBe(true);
    expect(isReminderTime(new Date("2026-12-15T08:00:00Z"))).toBe(false);
    expect(isReminderTime(new Date("2026-07-15T06:00:00Z"))).toBe(true);
    expect(isReminderTime(new Date("2026-07-15T05:30:00Z"))).toBe(false);
  });
});

it("expects nobody on a public holiday, unless an odd jobs person has a job", () => {
  expect(isCheckDay({ workDays: [5] }, "2026-12-25", true)).toBe(false);
  expect(isCheckDay({ workDays: [], oddJobs: true }, "2026-12-25", true)).toBe(true);
});
