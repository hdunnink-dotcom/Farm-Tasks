import { describe, expect, it } from "vitest";
import { publicHoliday, publicHolidays } from "./holidays";

describe("public holidays in Nelson Tasman", () => {
  it("lists 2027", () => {
    expect(publicHolidays(2027)).toEqual({
      "2027-01-01": "New Year's Day",
      "2027-01-04": "Day after New Year's Day",
      "2027-02-01": "Nelson Anniversary Day",
      "2027-02-08": "Waitangi Day",
      "2027-03-26": "Good Friday",
      "2027-03-29": "Easter Monday",
      "2027-04-26": "Anzac Day",
      "2027-06-07": "King's Birthday",
      "2027-06-25": "Matariki",
      "2027-10-25": "Labour Day",
      "2027-12-27": "Christmas Day",
      "2027-12-28": "Boxing Day",
    });
  });
  it("keeps weekday holidays on their own day", () => {
    expect(publicHoliday("2026-12-25")).toBe("Christmas Day");
    expect(publicHoliday("2026-12-28")).toBe("Boxing Day");
    expect(publicHoliday("2026-12-26")).toBe("");
    expect(publicHoliday("2026-07-10")).toBe("Matariki");
    expect(publicHoliday("2028-01-03")).toBe("New Year's Day");
    expect(publicHoliday("2028-01-04")).toBe("Day after New Year's Day");
    expect(publicHoliday("2033-12-26")).toBe("Boxing Day");
    expect(publicHoliday("2033-12-27")).toBe("Christmas Day");
    expect(publicHoliday("2026-02-02")).toBe("Nelson Anniversary Day");
  });
  it("has no holiday on an ordinary day or an odd date", () => {
    expect(publicHoliday("2027-05-11")).toBe("");
    expect(publicHoliday("")).toBe("");
  });
});
