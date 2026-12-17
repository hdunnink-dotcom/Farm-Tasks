import { describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({ db: {}, farmWorkEntries: {}, farmWorkEntryEvents: {} }));

import { checkHours, entryFlags, hoursAction, toHoursEvent } from "./work-entries";

describe("hoursAction", () => {
  it("names what changed, or nothing when the hours are the same", () => {
    expect(hoursAction(null, 120)).toBe("added");
    expect(hoursAction(120, 150)).toBe("changed");
    expect(hoursAction(120, 0)).toBe("removed");
    expect(hoursAction(120, 120)).toBeNull();
    expect(hoursAction(null, 0)).toBeNull();
  });
});

describe("entryFlags", () => {
  const created = new Date("2026-12-17T04:00:00.000Z"); // Thu 17 Dec, 5 pm in Auckland

  it("marks nothing for hours saved once by the person who worked", () => {
    expect(entryFlags({ memberId: "kit", createdAt: created, updatedAt: created, updatedById: "kit", updatedByName: "Kit" }))
      .toEqual({ savedOn: "2026-12-17", changed: false, changedByName: "" });
  });

  it("uses the Auckland day the entry was last saved", () => {
    const lateEvening = new Date("2026-12-18T11:30:00.000Z"); // Sat 19 Dec, 12:30 am in Auckland
    expect(entryFlags({ memberId: "kit", createdAt: created, updatedAt: lateEvening, updatedById: "kit", updatedByName: "Kit" }))
      .toEqual({ savedOn: "2026-12-19", changed: true, changedByName: "" });
  });

  it("names Harnold when he changed someone's hours", () => {
    const later = new Date("2026-12-18T02:00:00.000Z");
    expect(entryFlags({ memberId: "kit", createdAt: created, updatedAt: later, updatedById: "harnold", updatedByName: "Harnold" }).changedByName).toBe("Harnold");
  });
});

describe("toHoursEvent", () => {
  it("gives hours, not minutes, and keeps who and when", () => {
    expect(toHoursEvent({
      id: "e1", entryId: "kit|a|2026-12-16", memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Mow rows", workDate: "2026-12-16",
      action: "changed", oldMinutes: 120, newMinutes: 150, byId: "harnold", byName: "Harnold", at: new Date("2026-12-17T04:00:00.000Z"),
    })).toEqual({
      id: "e1", memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Mow rows", date: "2026-12-16",
      action: "changed", oldHours: 2, newHours: 2.5, byId: "harnold", byName: "Harnold", at: "2026-12-17T04:00:00.000Z",
    });
  });
});

describe("checkHours", () => {
  it("lets Harnold go further back than 14 days", () => {
    expect(checkHours({ date: "2026-11-01", hours: 2 }, "2026-12-17")).toEqual({ error: "Hours can only be recorded for the last 14 days." });
    expect(checkHours({ date: "2026-11-01", hours: 2 }, "2026-12-17", { anyDay: true })).toEqual({ minutes: 120 });
  });
});
