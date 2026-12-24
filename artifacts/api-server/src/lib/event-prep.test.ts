import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ create: vi.fn(), routines: vi.fn() }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: state.create } }, claudeModel: () => "claude-test" }));
vi.mock("./calendar-request", () => ({ requestGoogleCalendar: vi.fn() }));
vi.mock("./routines", () => ({ loadRoutines: state.routines, routineLines: (list: string[]) => list }));
vi.mock("@workspace/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@workspace/db")>()), db: {} }));

import { calendarIdFrom, draftPrep, prepJobs, type FarmEvent } from "./event-prep";

const EVENT: FarmEvent = { sourceId: "typed:1", title: "Owner arrives", date: "2027-01-20", notes: "Stays a week", link: "", from: "Typed in" };
const raw = (over: Record<string, unknown> = {}) => ({ title: "Mow around the house", category: "Property & Grounds", daysBefore: 2, hours: 3.1, urgency: "Medium", why: "Tidy for the visit", details: "", ...over });

beforeEach(() => {
  state.create.mockReset();
  state.routines.mockReset().mockResolvedValue(["Mowing, Home block (Property & Grounds): about 5 h each time"]);
});

describe("the calendar", () => {
  it("is taken from an id or a calendar link", () => {
    expect(calendarIdFrom("  farm123@group.calendar.google.com ")).toBe("farm123@group.calendar.google.com");
    expect(calendarIdFrom("https://calendar.google.com/calendar/embed?src=farm123%40group.calendar.google.com&ctz=Pacific%2FAuckland")).toBe("farm123@group.calendar.google.com");
    expect(calendarIdFrom(`https://calendar.google.com/calendar/u/0?cid=${Buffer.from("farm123@group.calendar.google.com").toString("base64").replace(/=+$/, "")}`)).toBe("farm123@group.calendar.google.com");
    expect(calendarIdFrom("")).toBe("");
    expect(calendarIdFrom("Farm events")).toBeNull();
  });
});

describe("prep jobs", () => {
  it("are due before the event and never in the past", () => {
    const jobs = prepJobs([raw(), raw({ title: "Order bedding", daysBefore: 60 }), raw({ title: "Air the rooms", daysBefore: -3 })], EVENT, "2027-01-05");
    expect(jobs.map((job) => [job.title, job.dueDate])).toEqual([["Order bedding", "2027-01-05"], ["Mow around the house", "2027-01-18"], ["Air the rooms", "2027-01-20"]]);
    expect(jobs[1]!.notes).toBe("Get ready for: Owner arrives, Wed 20 January.\nAbout 3 h.");
  });

  it("keep to the farm's categories, once each", () => {
    const jobs = prepJobs([raw({ category: "Housekeeping" }), raw({ title: "mow around the house " }), raw({ title: " " })], EVENT, "2027-01-05");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.groupName).toBe("Farm management");
  });
});

describe("asking Claude", () => {
  const answer = (value: unknown, stop_reason = "end_turn") => state.create.mockResolvedValue({ stop_reason, content: [{ type: "text", text: JSON.stringify(value) }] });

  it("gives it the event, the playbook and the farm's routines", async () => {
    answer({ jobs: [raw()] });
    expect(await draftPrep(EVENT, "Always check the water first", "2027-01-05")).toHaveLength(1);
    const sent = JSON.stringify(state.create.mock.calls[0]![0]);
    for (const part of ["Owner arrives", "2027-01-20", "Always check the water first", "Mowing, Home block"]) expect(sent).toContain(part);
  });

  it("fails loudly, so the event is tried again later", async () => {
    answer({ jobs: [] }, "max_tokens");
    await expect(draftPrep(EVENT, "", "2027-01-05")).rejects.toThrow("max_tokens");
  });

  it("goes on without routines when they can't be read", async () => {
    state.routines.mockRejectedValue(new Error("sheet"));
    answer({ jobs: [raw()] });
    expect(await draftPrep(EVENT, "", "2027-01-05")).toHaveLength(1);
  });
});
