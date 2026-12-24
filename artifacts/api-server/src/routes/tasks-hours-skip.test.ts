import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  appendCompletion: vi.fn(),
  completions: [] as Array<Record<string, unknown>>,
  createTask: vi.fn(),
  isHarnold: vi.fn(),
  isMaster: vi.fn(),
  listAttachments: vi.fn(),
  listCompletions: vi.fn(),
  listTasks: vi.fn(),
  requireMember: vi.fn(),
  tasks: [] as Array<Record<string, unknown>>,
  updateTask: vi.fn(),
  recordMove: vi.fn(),
  listMoves: vi.fn(),
  findMove: vi.fn(),
  markSeen: vi.fn(),
  markUndone: vi.fn(),
  findTask: vi.fn(),
  setDayOrder: vi.fn(),
  clearPinsForTask: vi.fn(),
  recordHours: vi.fn(),
  listWorkedHours: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { select: vi.fn() },
  farmMembers: {},
}));

vi.mock("@clerk/express", () => ({
  getAuth: vi.fn(),
}));

vi.mock("../lib/farm-access", () => ({
  isHarnold: state.isHarnold,
  isMaster: state.isMaster,
  requireMember: state.requireMember,
}));

vi.mock("../lib/farm-attachments", () => ({
  listReadyAttachments: state.listAttachments,
}));

vi.mock("../lib/farm-sheet", () => ({
  listTaskMoves: state.listMoves,
  setDayOrder: state.setDayOrder,
  recordTaskMove: state.recordMove,
  appendCompletionRecord: state.appendCompletion,
  createSheetTask: state.createTask,
  deleteSheetTask: vi.fn(),
  farmSheetSource: "Google Sheets",
  farmSheetSourceUrl: "https://docs.google.com/spreadsheets/d/test-sheet/edit",
  findSheetTask: state.findTask,
  findTaskMove: state.findMove,
  markTaskMoveSeen: state.markSeen,
  markTaskMoveUndone: state.markUndone,
  listSheetTasks: state.listTasks,
  listCompletionRecords: state.listCompletions,
  updateSheetTask: state.updateTask,
}));

vi.mock("../lib/task-pins", () => ({
  clearPinsForTask: state.clearPinsForTask,
}));

vi.mock("../lib/work-entries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/work-entries")>()),
  recordHours: state.recordHours,
  workedHoursReply: (saved: Record<string, unknown> | null, memberId: string, memberName: string, date: string) => saved
    ? { memberId: saved.memberId, memberName: saved.memberName, date: saved.date, hours: saved.hours, savedOn: saved.savedOn, changed: saved.changed, changedByName: saved.changedByName }
    : { memberId, memberName, date, hours: 0, savedOn: TODAY, changed: false, changedByName: "" },
  listWorkedHours: state.listWorkedHours,
}));

vi.mock("../lib/daily-plan", () => ({
  queueDailyPlanRefresh: vi.fn(),
}));

vi.mock("../lib/task-repository", () => ({
  readMutationReceipt: vi.fn(),
  writeMutationReceipt: vi.fn(),
}));

import router from "./tasks";

function task(
  id: string,
  workerId: string,
  reviewStatus: "approved" | "pending" | "rejected",
  title: string,
): Record<string, unknown> {
  return {
    id,
    group: "Orchards",
    task: title,
    done: false,
    urgency: "Medium",
    month: "2026-08",
    location: "",
    latitude: null,
    longitude: null,
    locationCapturedAt: "",
    atlasLink: "",
    notes: "",
    link: "",
    subtasks: [],
    attachmentIds: [],
    source: "Manual",
    calendarEventId: "",
    calendarRecurringEventId: "",
    calendarStart: "",
    calendarUpdated: "",
    updatedAt: "2026-08-30T00:00:00.000Z",
    assigneeId: workerId,
    assigneeName: workerId === "jason" ? "Jason" : "Tom",
    repeatWeekly: false,
    reviewStatus,
    submittedById: workerId,
    submittedByName: workerId === "jason" ? "Jason" : "Tom",
    ...(reviewStatus === "rejected"
      ? { reviewNote: "Add a photo of the repaired gate." }
      : {}),
  };
}

async function request(
  method: "GET" | "POST" | "PATCH" | "PUT",
  path: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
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
  if (!address || typeof address === "string") throw new Error("Test server did not expose a TCP port.");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const responseBody = await response.text();
    try {
      return { status: response.status, body: JSON.parse(responseBody) as Record<string, unknown> };
    } catch {
      throw new Error(`Expected JSON from ${method} ${path}, received ${response.status}: ${responseBody}`);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}



const KIT = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const HARNOLD = { clerkId: "boss", displayName: "Harnold", role: "master", status: "active" };
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
function daysAgo(n: number): string {
  const [y, m, d] = TODAY.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.tasks = [
    { ...task("a", "kit", "approved", "Job a"), assigneeIds: ["kit"], scheduledDates: [TODAY], calendarStart: TODAY },
    { ...task("b", "lou", "approved", "Job b"), assigneeId: "lou", assigneeIds: ["lou"], submittedById: "boss", scheduledDates: [TODAY], calendarStart: TODAY },
  ];
  state.listTasks.mockImplementation(async () => state.tasks);
  state.findTask.mockImplementation(async (id: string) => state.tasks.find((item) => item.id === id));
  state.listAttachments.mockResolvedValue(new Map());
  state.listMoves.mockResolvedValue([]);
  state.listWorkedHours.mockResolvedValue(new Map());
  state.recordHours.mockImplementation(async (input: { memberId: string; memberName: string; taskId: string; taskTitle: string; date: string; minutes: number }) =>
    input.minutes ? { ...input, hours: input.minutes / 60, note: "", savedOn: TODAY, changed: false, changedByName: "" } : null);
  state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
  state.requireMember.mockResolvedValue(KIT);
  state.updateTask.mockImplementation(async (taskId: string, changes: Record<string, unknown>) => {
    const current = state.tasks.find((item) => item.id === taskId);
    const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
    const updated = { ...current, ...defined };
    state.tasks = state.tasks.map((item) => item.id === taskId ? updated : item);
    return updated;
  });
});

describe("hours on a job", () => {
  it("records my own hours on my job, in minutes", async () => {
    const response = await request("PUT", "/tasks/a/hours/me", { date: TODAY, hours: 2.5 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ memberId: "kit", memberName: "Kit", date: TODAY, hours: 2.5, savedOn: TODAY, changed: false, changedByName: "" });
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ memberId: "kit", taskId: "a", taskTitle: "Job a", date: TODAY, minutes: 150, byId: "kit", byName: "Kit" }));
  });

  it("keeps the activity sent with job hours", async () => {
    await request("PUT", "/tasks/a/hours/me", { date: TODAY, hours: 1, activity: "Mowing" });
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ taskId: "a", activity: "Mowing", category: "Orchards" }));
  });

  it("refuses hours on a job I am not on", async () => {
    const response = await request("PUT", "/tasks/b/hours/me", { date: TODAY, hours: 2 });
    expect(response.status).toBe(403);
    expect(state.recordHours).not.toHaveBeenCalled();
  });

  it("lets Harnold record his own hours on any job", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/tasks/b/hours/me", { date: TODAY, hours: 1 });
    expect(response.status).toBe(200);
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ memberId: "boss", minutes: 60, byId: "boss" }));
  });

  it("removes my hours when I send 0", async () => {
    const response = await request("PUT", "/tasks/a/hours/me", { date: TODAY, hours: 0 });
    expect(response.status).toBe(200);
    expect(state.recordHours).toHaveBeenCalledWith(expect.objectContaining({ memberId: "kit", taskId: "a", date: TODAY, minutes: 0 }));
    expect(response.body.hours).toBe(0);
  });

  it.each([
    [{ date: TODAY, hours: 17 }],
    [{ date: TODAY, hours: 0.3 }],
    [{ date: TODAY, hours: -1 }],
    [{ date: daysAgo(-1), hours: 2 }],
    [{ date: daysAgo(15), hours: 2 }],
    [{ date: "17/12/2026", hours: 2 }],
  ])("refuses %j", async (body) => {
    const response = await request("PUT", "/tasks/a/hours/me", body);
    expect(response.status).toBe(400);
    expect(state.recordHours).not.toHaveBeenCalled();
  });

  it("accepts hours from up to 14 days ago", async () => {
    const response = await request("PUT", "/tasks/a/hours/me", { date: daysAgo(14), hours: 8 });
    expect(response.status).toBe(200);
  });

  it("gives 404 for a job that is not there yet", async () => {
    const response = await request("PUT", "/tasks/zz/hours/me", { date: TODAY, hours: 1 });
    expect(response.status).toBe(404);
  });

  it("lists the hours worked with each job", async () => {
    state.listWorkedHours.mockResolvedValue(new Map([["a", [{ memberId: "kit", memberName: "Kit", date: TODAY, hours: 2 }]]]));
    const response = await request("GET", "/tasks");
    const tasks = response.body.tasks as Array<{ id: string; workedHours: unknown[] }>;
    expect(tasks.find((t) => t.id === "a")?.workedHours).toEqual([{ memberId: "kit", memberName: "Kit", date: TODAY, hours: 2 }]);
  });

  it("still lists the jobs when the hours can't be read", async () => {
    state.listWorkedHours.mockRejectedValue(new Error("db down"));
    const response = await request("GET", "/tasks");
    expect(response.status).toBe(200);
    expect((response.body.tasks as Array<{ workedHours: unknown[] }>)[0].workedHours).toEqual([]);
  });
});

describe("skipping a job", () => {
  it("lets a worker skip their job with a reason", async () => {
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true, skipReason: "  Already mown by the contractor " });
    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("a", expect.objectContaining({ done: true, skippedReason: "Already mown by the contractor", skippedById: "kit", skippedByName: "Kit", skipCheckedAt: null }), undefined);
    expect(state.appendCompletion).toHaveBeenCalledWith(expect.objectContaining({ taskId: "a", outcome: "skipped" }));
    expect(state.clearPinsForTask).toHaveBeenCalledWith("a");
  });

  it("counts Harnold's own skip as checked", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true, skipReason: "Not this year" });
    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("a", expect.objectContaining({ skippedReason: "Not this year", skipCheckedAt: expect.any(String) }), undefined);
  });

  it("makes the next copy of a skipped repeating job open and not skipped", async () => {
    state.tasks[0] = { ...state.tasks[0], recurrence: "weekly", repeatWeekly: true };
    state.createTask.mockImplementation(async (input: Record<string, unknown>) => input);
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true, skipReason: "Did it Friday" });
    expect(response.status).toBe(200);
    expect(state.createTask).toHaveBeenCalledTimes(1);
    expect(state.createTask).toHaveBeenCalledWith(expect.objectContaining({ done: false, skippedReason: "", skippedById: "", skippedByName: "", skipCheckedAt: null }));
    expect(state.appendCompletion).toHaveBeenCalledWith(expect.objectContaining({ taskId: "a", outcome: "skipped" }));
  });

  it("needs a reason to skip", async () => {
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true, skipReason: "   " });
    expect(response.status).toBe(400);
    expect(state.updateTask).not.toHaveBeenCalled();
  });

  it("marks a normal Done as done", async () => {
    await request("PATCH", "/tasks/a", { task: "Job a", done: true });
    expect(state.appendCompletion).toHaveBeenCalledWith(expect.objectContaining({ outcome: "done" }));
  });

  it("clears the skip when the job is put back", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.tasks[0] = { ...state.tasks[0], done: true, skippedReason: "Not needed", skippedById: "kit", skippedByName: "Kit" };
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: false });
    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("a", expect.objectContaining({ done: false, skippedReason: "", skippedById: "", skippedByName: "", skipCheckedAt: null }), undefined);
  });

  it("shows Harnold the skips he has not checked", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.tasks[0] = { ...state.tasks[0], done: true, skippedReason: "Not needed", skippedByName: "Kit", skipCheckedAt: null };
    state.tasks[1] = { ...state.tasks[1], done: true, skippedReason: "Rain", skippedByName: "Lou", skipCheckedAt: "2026-12-01T00:00:00.000Z" };
    const response = await request("GET", "/tasks/skipped");
    expect(response.status).toBe(200);
    expect(response.body.uncheckedCount).toBe(1);
    expect((response.body.tasks as Array<{ id: string }>).map((t) => t.id)).toEqual(["a"]);
  });

  it("keeps the skipped list for Harnold", async () => {
    const response = await request("GET", "/tasks/skipped");
    expect(response.status).toBe(403);
  });

  it("lets Harnold mark a skip as checked", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.tasks[0] = { ...state.tasks[0], done: true, skippedReason: "Not needed", skipCheckedAt: null };
    const response = await request("POST", "/tasks/a/skip-checked");
    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("a", expect.objectContaining({ skipCheckedAt: expect.any(String) }));
  });
});

describe("skipped jobs in the counts", () => {
  const record = (taskId: string, outcome: "done" | "skipped") => ({
    eventId: `completion:${taskId}`, taskId, taskTitle: `Job ${taskId}`, scheduledDate: TODAY, completedAt: `${TODAY}T10:00:00+13:00`,
    completedById: "kit", completedByName: "Kit", group: "Orchards", location: "", source: "Manual", recurrence: "none",
    assigneeIds: ["kit"], assigneeNames: ["Kit"], outcome,
  });

  it("leaves skips out of the jobs done this month", async () => {
    state.tasks[0] = { ...state.tasks[0], done: true };
    state.listCompletions.mockResolvedValue([record("a", "done"), record("z", "skipped")]);
    const response = await request("GET", `/tasks/monthly-summary?month=${TODAY.slice(0, 7)}`);
    expect(response.status).toBe(200);
    expect(response.body.completed).toBe(1);
  });

  it("leaves skips out of the done count", async () => {
    state.tasks[0] = { ...state.tasks[0], done: true, skippedReason: "Not needed" };
    const response = await request("GET", "/tasks/summary");
    expect(response.status).toBe(200);
    expect(response.body.done).toBe(0);
  });
});
