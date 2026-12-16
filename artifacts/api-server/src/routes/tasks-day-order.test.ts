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



const WORKER = { clerkId: "otto", displayName: "Otto", role: "worker", status: "active" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };
const DAY = "2026-12-17";

function onDay(id: string, worker: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...task(id, worker, "approved", `Job ${id}`), assigneeIds: [worker], scheduledDates: [DAY], calendarStart: DAY, ...extra };
}

describe("PUT /tasks/day-order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.tasks = [onDay("a", "otto"), onDay("b", "otto"), onDay("c", "eli"), onDay("x", "otto", { scheduledDates: ["2026-12-18"], calendarStart: "2026-12-18" })];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.requireMember.mockResolvedValue(HARNOLD);
    state.setDayOrder.mockResolvedValue(undefined);
  });

  it("lets Harnold set the order for a day", async () => {
    const response = await request("PUT", "/tasks/day-order", { date: DAY, taskIds: ["b", "c", "a"] });

    expect(response.status).toBe(200);
    expect(state.setDayOrder).toHaveBeenCalledWith(DAY, { b: 1, c: 2, a: 3 });
    expect(response.body).toEqual({ date: DAY, taskIds: ["b", "c", "a"] });
  });

  it("keeps a job left out in its spot", async () => {
    state.tasks = [onDay("a", "otto", { dayOrder: { [DAY]: 1 } }), onDay("b", "otto", { dayOrder: { [DAY]: 2 } }), onDay("c", "eli", { dayOrder: { [DAY]: 3 } })];

    await request("PUT", "/tasks/day-order", { date: DAY, taskIds: ["c", "a"] });

    // a and c swap the two spots they held; b keeps spot 2.
    expect(state.setDayOrder).toHaveBeenCalledWith(DAY, { c: 1, b: 2, a: 3 });
  });

  it("lets a worker reorder their own jobs inside the spots they hold", async () => {
    state.requireMember.mockResolvedValue(WORKER);
    state.tasks = [onDay("a", "otto", { dayOrder: { [DAY]: 1 } }), onDay("c", "eli", { dayOrder: { [DAY]: 2 } }), onDay("b", "otto", { dayOrder: { [DAY]: 3 } })];

    const response = await request("PUT", "/tasks/day-order", { date: DAY, taskIds: ["b", "a"] });

    expect(response.status).toBe(200);
    expect(state.setDayOrder).toHaveBeenCalledWith(DAY, { b: 1, c: 2, a: 3 });
    expect(response.body).toEqual({ date: DAY, taskIds: ["b", "a"] });
  });

  it("lets a worker order a day that holds their own job still waiting for Harnold", async () => {
    state.requireMember.mockResolvedValue(WORKER);
    state.tasks = [onDay("a", "otto", { dayOrder: { [DAY]: 1 } }), onDay("p", "otto", { reviewStatus: "pending", submittedById: "otto" })];

    const response = await request("PUT", "/tasks/day-order", { date: DAY, taskIds: ["p", "a"] });

    expect(response.status).toBe(200);
    expect(state.setDayOrder).toHaveBeenCalledWith(DAY, { p: 1, a: 2 });
  });

  it("refuses jobs that are not on that day or not the worker's", async () => {
    state.requireMember.mockResolvedValue(WORKER);
    for (const taskIds of [["a", "x"], ["a", "c"], ["a", "nope"]]) {
      const response = await request("PUT", "/tasks/day-order", { date: DAY, taskIds });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Those jobs are not all on that day.");
    }
    expect(state.setDayOrder).not.toHaveBeenCalled();
  });

  it("refuses a bad day", async () => {
    const response = await request("PUT", "/tasks/day-order", { date: "17 Dec", taskIds: ["a"] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Pick a valid day.");
  });

  it("is not a move, so Harnold is not told", async () => {
    state.requireMember.mockResolvedValue(WORKER);
    await request("PUT", "/tasks/day-order", { date: DAY, taskIds: ["b", "a"] });
    expect(state.recordMove).not.toHaveBeenCalled();
    expect(state.updateTask).not.toHaveBeenCalled();
  });
});
