import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aucklandDate } from "@workspace/planner-rules";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  isMaster: vi.fn(),
  findTask: vi.fn(),
  listHoursPeriod: vi.fn(),
  recordHours: vi.fn(),
  findWorkEntry: vi.fn(),
  findActiveMember: vi.fn(),
  listTasks: vi.fn(),
  saveOtherHours: vi.fn(),
  listSubmittedDays: vi.fn(),
  submitDay: vi.fn(),
  approvedMonths: vi.fn(),
  saveClock: vi.fn(),
  listClock: vi.fn(),
  listJobTimes: vi.fn(),
  clearPin: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster }));
vi.mock("../lib/farm-sheet", () => ({ findSheetTask: state.findTask, listSheetTasks: state.listTasks }));
vi.mock("../lib/clock", () => ({ saveClock: state.saveClock, listClock: state.listClock, listJobTimes: state.listJobTimes }));
vi.mock("../lib/task-pins", () => ({ clearPin: state.clearPin }));
vi.mock("../lib/work-days", () => ({ listSubmittedDays: state.listSubmittedDays, submitDay: state.submitDay }));
vi.mock("../lib/month-lock", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/month-lock")>()), approvedMonths: state.approvedMonths }));
vi.mock("../lib/work-entries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/work-entries")>()),
  listHoursPeriod: state.listHoursPeriod,
  recordHours: state.recordHours,
  findWorkEntry: state.findWorkEntry,
  findActiveMember: state.findActiveMember,
  saveOtherHours: state.saveOtherHours,
}));

import { MonthApprovedError } from "../lib/month-lock";
import router from "./hours";

async function request(method: "GET" | "PUT", path: string, body?: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = { error: vi.fn(), warn: vi.fn() } as unknown as typeof req.log;
    next();
  });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const KIT = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };
const TODAY = aucklandDate(new Date());
function daysAgo(days: number): string {
  const [year, month, day] = TODAY.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.requireMember.mockResolvedValue(KIT);
  state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
  state.listHoursPeriod.mockResolvedValue({ entries: [], history: [] });
  state.listSubmittedDays.mockResolvedValue([]);
  state.approvedMonths.mockResolvedValue(new Set());
  state.clearPin.mockResolvedValue(undefined);
  state.listClock.mockResolvedValue([]);
  state.listJobTimes.mockResolvedValue([]);
  state.saveClock.mockImplementation(async ({ memberId, memberName, date, start, finish, breakMinutes }: Record<string, unknown>) => ({ saved: start ? { memberId, memberName, date, start, finish, breakMinutes, changedByName: "" } : null, submitted: false }));
  state.submitDay.mockImplementation(async (input: Record<string, unknown>) => ({ ...input, submittedAt: "2026-12-24T05:00:00.000Z" }));
  state.findTask.mockImplementation(async (id: string) => id === "a"
    ? { id: "a", task: "Mow rows", assigneeIds: ["kit", "lou"], assigneeNames: ["Kit", "Lou"] } : undefined);
  state.findWorkEntry.mockResolvedValue(null);
  state.findActiveMember.mockImplementation(async (id: string) => id === "sam" ? { memberId: "sam", memberName: "Sam" } : null);
  state.listTasks.mockResolvedValue([{ id: "a", group: "Orchard", location: " Apple block " }]);
  state.recordHours.mockImplementation(async (input: Record<string, unknown>) => ({ ...input, hours: Number(input.minutes) / 60, note: "", savedOn: TODAY, changed: true, changedByName: "Harnold" }));
  state.saveOtherHours.mockImplementation(async (input: Record<string, unknown>) => ({
    saved: { ...input, hours: Number(input.minutes) / 60, savedOn: TODAY, changed: false, changedByName: "" },
  }));
});

describe("GET /hours", () => {
  it("gives a worker their own hours only, whoever they ask for", async () => {
    const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20&memberId=lou");
    expect(response.status).toBe(200);
    expect(state.listHoursPeriod).toHaveBeenCalledWith("2026-12-14", "2026-12-20", "kit");
    expect(response.body).toEqual({ from: "2026-12-14", to: "2026-12-20", entries: [], history: [], days: [], clocks: [], jobTimes: [] });
    expect(state.listClock).toHaveBeenCalledWith("2026-12-14", "2026-12-20", "kit");
    expect(state.listJobTimes).toHaveBeenCalledWith("2026-12-14", "2026-12-20", "kit");
    expect(state.listSubmittedDays).toHaveBeenCalledWith("2026-12-14", "2026-12-20", "kit");
  });

  it("gives Harnold everyone, or the person he picks", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
    expect(state.listHoursPeriod).toHaveBeenLastCalledWith("2026-12-14", "2026-12-20", undefined);
    await request("GET", "/hours?from=2026-12-14&to=2026-12-20&memberId=lou");
    expect(state.listHoursPeriod).toHaveBeenLastCalledWith("2026-12-14", "2026-12-20", "lou");
  });

  const saved = (extra: Record<string, unknown>) => ({
    memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Mow rows", date: "2026-12-14", hours: 2, note: "",
    savedOn: "2026-12-14", changed: false, changedByName: "", activity: "", category: "", ...extra,
  });

  it("adds each job's work type and block, blank for a job that is gone", async () => {
    state.listHoursPeriod.mockResolvedValue({ entries: [saved({}), saved({ taskId: "gone", taskTitle: "Old job" })], history: [] });
    const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
    expect(response.body.entries.map((e: { category: string; location: string }) => [e.category, e.location]))
      .toEqual([["Orchard", "Apple block"], ["", ""]]);
  });

  it("takes the type of work from the job when none was given, and keeps the saved category of a job that is gone", async () => {
    state.listTasks.mockResolvedValue([{ id: "a", group: "Orchards", workType: "Mowing and mulching", location: "" }]);
    state.listHoursPeriod.mockResolvedValue({ entries: [
      saved({ category: "Projects" }), saved({ activity: "Pruning" }), saved({ taskId: "gone", category: "Projects" }),
    ], history: [] });
    const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
    expect(response.body.entries.map((e: { category: string; activity: string }) => [e.category, e.activity]))
      .toEqual([["Orchards", "Mowing and mulching"], ["Orchards", "Pruning"], ["Projects", ""]]);
  });

  it("uses the saved work type for hours that are not on a job", async () => {
    state.listHoursPeriod.mockResolvedValue({ entries: [
      saved({ taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin", category: "Farm management", activity: "General admin" }),
    ], history: [] });
    const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
    expect(response.body.entries[0]).toMatchObject({ category: "Farm management", location: "", activity: "General admin" });
  });

  it("still gives the hours when the job list can't be read", async () => {
    state.listHoursPeriod.mockResolvedValue({ entries: [saved({})], history: [] });
    state.listTasks.mockRejectedValue(new Error("down"));
    const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
    expect(response.status).toBe(200);
    expect(response.body.entries[0]).toMatchObject({ category: "", location: "" });
  });

  it("refuses a bad or very long period", async () => {
    expect((await request("GET", "/hours?from=2026-12-20&to=2026-12-14")).status).toBe(400);
    expect((await request("GET", "/hours?from=nope&to=2026-12-14")).status).toBe(400);
    expect((await request("GET", "/hours?from=2026-01-01&to=2026-12-31")).status).toBe(400);
  });
});

describe("PUT /hours/:memberId/:taskId", () => {
  it("is for Harnold only", async () => {
    const response = await request("PUT", "/hours/lou/a", { date: TODAY, hours: 2 });
    expect(response.status).toBe(403);
    expect(state.recordHours).not.toHaveBeenCalled();
  });

  it("lets Harnold correct a person's hours, keeping them as theirs and logging him", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/hours/lou/a", { date: daysAgo(40), hours: 2.5 });
    expect(response.status).toBe(200);
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "lou", memberName: "Lou", taskId: "a", taskTitle: "Mow rows", date: daysAgo(40), minutes: 150, byId: "harnold", byName: "Harnold",
    }));
    expect(response.body).toMatchObject({ memberId: "lou", hours: 2.5, changedByName: "Harnold" });
  });

  it("keeps the name from the saved entry when the person is no longer on the job", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({ memberId: "sam", memberName: "Sam", taskId: "a", taskTitle: "Mow rows", date: TODAY, hours: 1, note: "", savedOn: TODAY, changed: false, changedByName: "" });
    await request("PUT", "/hours/sam/a", { date: TODAY, hours: 1.5 });
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ memberId: "sam", memberName: "Sam" }));
  });

  it("adds hours on a job for someone who was not on it, but not for a stranger", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/sam/a", { date: TODAY, hours: 3 })).status).toBe(200);
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ memberId: "sam", memberName: "Sam", taskId: "a", minutes: 180 }));
    state.recordHours.mockClear();
    expect((await request("PUT", "/hours/nobody/a", { date: TODAY, hours: 3 })).status).toBe(404);
    expect(state.recordHours).not.toHaveBeenCalled();
  });

  it("still corrects hours on a job that is deleted", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({ memberId: "sam", memberName: "Sam", taskId: "zz", taskTitle: "Old job", category: "Orchards", date: TODAY, hours: 1, note: "", savedOn: TODAY, changed: false, changedByName: "" });
    expect((await request("PUT", "/hours/sam/zz", { date: TODAY, hours: 1.5 })).status).toBe(200);
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ taskId: "zz", taskTitle: "Old job", category: "Orchards", memberName: "Sam" }));
  });

  it("refuses a day still to come and a missing job", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/lou/a", { date: "2999-01-01", hours: 2 })).status).toBe(400);
    expect((await request("PUT", "/hours/lou/zz", { date: TODAY, hours: 2 })).status).toBe(404);
  });
});

describe("PUT /hours/:memberId/other", () => {
  const body = { date: daysAgo(40), hours: 2, category: "Orchards", activity: "Pruning", note: "Top rows" };

  it("lets a manager add a person's hours that are not on a job, on any day", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/hours/sam/other", body);
    expect(response.status).toBe(200);
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "sam", memberName: "Sam", taskTitle: "Orchards: Pruning", minutes: 120, note: "Top rows", byId: "harnold", byName: "Harnold",
    }));
    expect(response.body).toMatchObject({ memberId: "sam", hours: 2, category: "Orchards" });
  });

  it("is for managers only, and only for people on the team", async () => {
    expect((await request("PUT", "/hours/sam/other", body)).status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/nobody/other", body)).status).toBe(404);
    expect(state.saveOtherHours).not.toHaveBeenCalled();
  });

  it("names the person when they already have those hours, and keeps an approved month shut", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.saveOtherHours.mockResolvedValueOnce({ error: "taken" });
    expect((await request("PUT", "/hours/sam/other", body)).body.error).toContain("Sam already has hours for Orchards: Pruning");
    state.saveOtherHours.mockRejectedValueOnce(new MonthApprovedError("2026-11"));
    expect((await request("PUT", "/hours/sam/other", body)).status).toBe(409);
  });
});

describe("PUT /hours/me/other", () => {
  const body = { date: TODAY, hours: 2, category: "Farm management", activity: "General admin", note: "Reply emails" };

  it("saves hours that are not on a job, with work type, activity and note", async () => {
    const response = await request("PUT", "/hours/me/other", body);
    expect(response.status).toBe(200);
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "kit", memberName: "Kit", taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin",
      category: "Farm management", activity: "General admin", note: "Reply emails", minutes: 120, byId: "kit",
    }));
    expect(state.findTask).not.toHaveBeenCalled();
    expect(response.body).toMatchObject({ taskId: "other-farm-management-general-admin", category: "Farm management", activity: "General admin", hours: 2 });
  });

  it("uses the work type alone as the title when there is no activity", async () => {
    await request("PUT", "/hours/me/other", { date: TODAY, hours: 1, category: "Property & Grounds" });
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({ taskId: "other-property-grounds-", taskTitle: "Property & Grounds", activity: "" }));
  });

  it("refuses other hours with no work type, or a day too long ago for crew", async () => {
    expect((await request("PUT", "/hours/me/other", { ...body, category: " " })).status).toBe(400);
    expect((await request("PUT", "/hours/me/other", { ...body, date: daysAgo(15) })).status).toBe(400);
    expect(state.saveOtherHours).not.toHaveBeenCalled();
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/me/other", { ...body, date: daysAgo(15) })).status).toBe(200);
  });

  it("takes a note of 1000 characters, not 1001", async () => {
    expect((await request("PUT", "/hours/me/other", { ...body, note: "x".repeat(1000) })).status).toBe(200);
    expect((await request("PUT", "/hours/me/other", { ...body, note: "x".repeat(1001) })).status).toBe(400);
  });

  it("changes an entry by its own id, so a new activity moves it", async () => {
    const response = await request("PUT", "/hours/me/other", { ...body, activity: "Planning", replacesTaskId: "other-farm-management-general-admin" });
    expect(response.status).toBe(200);
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "kit", replacesTaskId: "other-farm-management-general-admin", taskId: "other-farm-management-planning", taskTitle: "Farm management: Planning", activity: "Planning",
    }));
    expect(state.recordHours).not.toHaveBeenCalled();
  });

  it("will not add over hours already saved for that work type, activity and day", async () => {
    state.saveOtherHours.mockResolvedValue({ error: "taken" });
    const response = await request("PUT", "/hours/me/other", body);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "You already have hours for Farm management: General admin that day. Change that line instead." });
  });

  it("says when the entry to change is gone", async () => {
    state.saveOtherHours.mockResolvedValue({ error: "not-found" });
    const response = await request("PUT", "/hours/me/other", { ...body, replacesTaskId: "other-farm-management-general-admin" });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Hours not found." });
  });

  it("changes an old category name from a phone that was offline", async () => {
    await request("PUT", "/hours/me/other", { ...body, category: "Admin" });
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({ category: "Farm management" }));
  });

  it("only changes hours that are not on a job this way", async () => {
    expect((await request("PUT", "/hours/me/other", { ...body, replacesTaskId: "a" })).status).toBe(400);
    expect(state.saveOtherHours).not.toHaveBeenCalled();
  });
});

describe("Harnold correcting hours not on a job", () => {
  it("lets Harnold correct someone's other hours", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({
      memberId: "kit", memberName: "Kit", taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin", date: daysAgo(1),
      hours: 2, note: "Reply emails", activity: "General admin", category: "Farm management", savedOn: daysAgo(1), changed: false, changedByName: "",
    });
    const response = await request("PUT", "/hours/kit/other-farm-management-general-admin", { date: daysAgo(1), hours: 3 });
    expect(response.status).toBe(200);
    expect(state.findTask).not.toHaveBeenCalled();
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "kit", memberName: "Kit", replacesTaskId: "other-farm-management-general-admin", taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin",
      category: "Farm management", activity: "General admin", note: "Reply emails", minutes: 180, byId: "harnold",
    }));
  });

  it("says when the other hours are not there", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/hours/kit/other-farm-management-general-admin", { date: daysAgo(1), hours: 3 });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Hours not found." });
  });

  it("moves someone's other hours to the new activity, so their own later changes find it", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({
      memberId: "kit", memberName: "Kit", taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin", date: daysAgo(1),
      hours: 2, note: "", activity: "General admin", category: "Farm management", savedOn: daysAgo(1), changed: false, changedByName: "",
    });
    const response = await request("PUT", "/hours/kit/other-farm-management-general-admin", { date: daysAgo(1), hours: 2, activity: "Mowing" });
    expect(response.status).toBe(200);
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      memberId: "kit", replacesTaskId: "other-farm-management-general-admin", taskId: "other-farm-management-mowing", taskTitle: "Farm management: Mowing", activity: "Mowing",
    }));
  });

  it("lets Harnold move other hours to another category", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({
      memberId: "kit", memberName: "Kit", taskId: "other-others-other", taskTitle: "Others: Other", date: daysAgo(1),
      hours: 2, note: "", activity: "Other", category: "Others", savedOn: daysAgo(1), changed: false, changedByName: "",
    });
    await request("PUT", "/hours/kit/other-others-other", { date: daysAgo(1), hours: 2, category: "Firewood", activity: "Cutting" });
    expect(state.saveOtherHours).toHaveBeenCalledWith(expect.objectContaining({
      replacesTaskId: "other-others-other", taskId: "other-firewood-cutting", taskTitle: "Firewood: Cutting", category: "Firewood",
    }));
  });

  it("says when Harnold's new activity is already on that day", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.findWorkEntry.mockResolvedValue({
      memberId: "kit", memberName: "Kit", taskId: "other-farm-management-general-admin", taskTitle: "Farm management: General admin", date: daysAgo(1),
      hours: 2, note: "", activity: "General admin", category: "Farm management", savedOn: daysAgo(1), changed: false, changedByName: "",
    });
    state.saveOtherHours.mockResolvedValue({ error: "taken" });
    const response = await request("PUT", "/hours/kit/other-farm-management-general-admin", { date: daysAgo(1), hours: 2, activity: "Mowing" });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Kit already has hours for Farm management: Mowing that day. Change that line instead." });
  });

  it("passes a new activity when Harnold sends one", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    await request("PUT", "/hours/lou/a", { date: daysAgo(1), hours: 2, activity: "Mowing" });
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ taskId: "a", activity: "Mowing" }));
  });
});

describe("PUT /hours/me/day", () => {
  it("submits my own day, also a day not worked", async () => {
    const response = await request("PUT", "/hours/me/day", { date: TODAY, hours: 6.5 });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ memberId: "kit", date: TODAY, hours: 6.5 });
    expect((await request("PUT", "/hours/me/day", { date: daysAgo(1), hours: 0 })).status).toBe(200);
    expect(state.submitDay).toHaveBeenLastCalledWith({ memberId: "kit", memberName: "Kit", date: daysAgo(1), hours: 0 });
  });

  it("asks to check again when the hours changed", async () => {
    state.submitDay.mockResolvedValue(null);
    const response = await request("PUT", "/hours/me/day", { date: TODAY, hours: 6.5 });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Your hours for that day have changed. Check them and submit again." });
  });

  it("refuses a day to come, and a day too long ago for crew", async () => {
    expect((await request("PUT", "/hours/me/day", { date: daysAgo(-1), hours: 0 })).status).toBe(400);
    expect((await request("PUT", "/hours/me/day", { date: daysAgo(20), hours: 0 })).status).toBe(400);
    expect(state.submitDay).not.toHaveBeenCalled();
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/me/day", { date: daysAgo(20), hours: 0 })).status).toBe(200);
  });
});

describe("PUT /hours/me/clock", () => {
  const put = (body: Record<string, unknown>) => request("PUT", "/hours/me/clock", { date: TODAY, start: "08:02", finish: "", breakMinutes: 0, ...body });
  const saved = () => state.saveClock.mock.lastCall![0] as Record<string, unknown>;

  it("clocks me in, whoever the body says, and leaves the job I am on alone", async () => {
    const { status, body } = await put({ tap: true, memberId: "lou" });
    expect(status).toBe(200);
    expect(body).toEqual({ submitted: false, clock: [{ memberId: "kit", memberName: "Kit", date: TODAY, start: "08:02", finish: "", breakMinutes: 0, changedByName: "" }] });
    expect(saved()).toMatchObject({ memberId: "kit", byId: "kit", tap: true, finish: null });
    expect(state.clearPin).not.toHaveBeenCalled();
  });

  it("clocks me out with my hours, and I am not on a job any more", async () => {
    await put({ finish: "16:32", breakMinutes: 30, jobs: [{ taskId: "a", hours: 6 }], other: [{ category: "Others", activity: " Driving ", hours: 2 }], submitHours: 8 });
    expect(saved()).toMatchObject({
      finish: "16:32", breakMinutes: 30, submitHours: 8,
      jobs: [{ taskId: "a", taskTitle: "Mow rows", minutes: 360 }], other: [{ category: "Others", activity: "Driving", minutes: 120 }],
    });
    expect(state.clearPin).toHaveBeenCalledWith("kit");
  });

  it("does not take me off a job when I put an earlier day right", async () => {
    expect((await put({ date: daysAgo(1), finish: "16:32", breakMinutes: 30 })).status).toBe(200);
    expect(state.clearPin).not.toHaveBeenCalled();
  });

  it("takes a day off the clock", async () => {
    expect((await put({ start: "" })).body).toEqual({ submitted: false, clock: [] });
  });

  it("refuses times, days and hours that can't be right", async () => {
    expect((await put({ finish: "07:00" })).body.error).toBe("The finish has to be after the start.");
    expect((await put({ date: daysAgo(-1) })).status).toBe(400);
    expect((await put({ date: daysAgo(20) })).status).toBe(400);
    expect((await put({ jobs: [{ taskId: "a", hours: 1.1 }] })).status).toBe(400);
    expect((await put({ other: [{ category: " ", activity: "", hours: 1 }] })).status).toBe(400);
    expect(state.saveClock).not.toHaveBeenCalled();
  });

  it("takes hours on my own jobs only, and on one I had hours on already", async () => {
    expect((await put({ jobs: [{ taskId: "gone", hours: 1 }] })).status).toBe(404);
    state.findTask.mockResolvedValue({ id: "a", task: "Mow rows", group: "Orchards", assigneeIds: ["lou"] });
    expect((await put({ jobs: [{ taskId: "a", hours: 1 }] })).status).toBe(403);
    expect(state.saveClock).not.toHaveBeenCalled();
    state.findWorkEntry.mockResolvedValue({ taskId: "a", taskTitle: "Mow rows", category: "Orchards" });
    expect((await put({ jobs: [{ taskId: "a", hours: 1 }] })).status).toBe(200);
  });

  it("gives the reason when the month is approved", async () => {
    state.saveClock.mockRejectedValue(new MonthApprovedError("2026-11"));
    expect(await put({})).toMatchObject({ status: 409, body: { error: expect.stringContaining("November 2026 is approved") } });
  });
});

describe("PUT /hours/:memberId/clock", () => {
  const body = { date: TODAY, start: "08:00", finish: "16:30", breakMinutes: 30 };
  it("is for managers", async () => {
    expect((await request("PUT", "/hours/sam/clock", body)).status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/hours/gone/clock", body)).status).toBe(404);
    expect((await request("PUT", "/hours/sam/clock", body)).status).toBe(200);
    expect(state.saveClock).toHaveBeenCalledWith({ memberId: "sam", memberName: "Sam", byId: "harnold", byName: "Harnold", ...body });
  });
});

describe("an approved month", () => {
  it("keeps the category it was approved with", async () => {
    state.approvedMonths.mockResolvedValue(new Set(["2026-11"]));
    state.listTasks.mockResolvedValue([{ id: "a", group: "Projects", workType: "Driveways", location: "Yard" }]);
    const entry = { memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Job", hours: 2, note: "", activity: "Pruning", category: "Orchards", savedOn: "2026-11-03", changed: false, changedByName: "" };
    state.listHoursPeriod.mockResolvedValue({ entries: [{ ...entry, date: "2026-11-03" }, { ...entry, date: "2026-12-01" }], history: [] });
    const { body } = await request("GET", "/hours?from=2026-11-01&to=2026-12-31");
    expect(body.entries.map((item: { category: string }) => item.category)).toEqual(["Orchards", "Projects"]);
  });
  it("refuses changes with the reason", async () => {
    state.saveOtherHours.mockRejectedValue(new MonthApprovedError("2026-11"));
    const { status, body } = await request("PUT", "/hours/me/other", { date: TODAY, hours: 2, category: "Orchards" });
    expect(status).toBe(409);
    expect(body.error).toContain("November 2026 is approved");
  });
});
