import { describe, expect, it } from "vitest";
import { CALENDAR_LINK_ON, isCalendarLinked } from "./calendar-link";

describe("calendar link", () => {
  it("is off, so imported jobs act like any other job", () => {
    expect(CALENDAR_LINK_ON).toBe(false);
    expect(isCalendarLinked({ source: "Google Calendar" })).toBe(false);
    expect(isCalendarLinked({ source: "Manual" })).toBe(false);
  });
});
