import { expect, it } from "vitest";
import type { SheetTask } from "./farm-sheet";
import { fromSeries } from "./calendar-series";
import { eventChanged } from "./orchard-calendar";

const job = (calendarStart: string, extra: Partial<SheetTask> = {}) => ({ calendarRecurringEventId: "cal:trap", calendarStart, location: "", latitude: null, longitude: null, markers: [], placeIds: [], estimatedHours: null, ...extra }) as unknown as SheetTask;
const next = { task: "Read the trap", calendarRecurringEventId: "cal:trap", calendarStart: "2027-02-01", location: "" };

it("gives a new repeat the place, markers and hours of the last job in its series that had them", () => {
  const markers = [{ id: "b", latitude: -41.2, longitude: 172.9 }];
  const tasks = [
    job("2027-01-04", { placeIds: ["old"], estimatedHours: 1, latitude: 1, longitude: 1 }),
    job("2027-01-18", { placeIds: ["pears"], location: "Pear block", latitude: -41.1, longitude: 172.8, locationCapturedAt: "2026-12-28", markers }),
    job("2027-01-25"),
    job("2027-01-30", { calendarRecurringEventId: "cal:other", placeIds: ["figs"], estimatedHours: 9 }),
  ];
  expect(fromSeries(next, tasks)).toEqual({ ...next, placeIds: ["pears"], location: "Pear block", latitude: -41.1, longitude: 172.8, locationCapturedAt: "2026-12-28", markers, estimatedHours: 1 });
});

it("keeps the location written in the calendar, and leaves a single event alone", () => {
  expect(fromSeries({ ...next, location: "Shed" }, [job("2027-01-04", { placeIds: ["pears"], location: "Pear block" })])).toMatchObject({ location: "Shed", placeIds: ["pears"] });
  const single = { ...next, calendarRecurringEventId: "" };
  expect(fromSeries(single, [job("2027-01-04", { calendarRecurringEventId: "", placeIds: ["pears"], estimatedHours: 2 })])).toEqual(single);
});

it("does not save a job again on every sync because its place was filled in on the farm", () => {
  const event = { ...next, group: "Orchards", month: "2027-02", notes: "", link: "", scheduledDates: ["2027-02-01"], calendarUpdated: "1" };
  const saved = { ...job("2027-02-01"), ...event, group: "Orchards and garden", location: "Pear block" } as unknown as SheetTask;
  expect(eventChanged(saved, event)).toBe(false);
  expect(eventChanged(saved, { ...event, notes: "Bring a ladder" })).toBe(true);
});
