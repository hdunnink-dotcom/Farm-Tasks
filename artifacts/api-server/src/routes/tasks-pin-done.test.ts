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

describe("finishing a pinned job", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.tasks = [{ ...task("a", "otto", "approved", "Job a"), assigneeIds: ["otto"], scheduledDates: ["2026-12-17"], calendarStart: "2026-12-17" }];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.findTask.mockImplementation(async (id: string) => state.tasks.find((item) => item.id === id));
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.requireMember.mockResolvedValue(WORKER);
    state.updateTask.mockImplementation(async (taskId: string, changes: Record<string, unknown>) => {
      const current = state.tasks.find((item) => item.id === taskId);
      const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
      const updated = { ...current, ...defined };
      state.tasks = state.tasks.map((item) => item.id === taskId ? updated : item);
      return updated;
    });
  });

  it("takes the pins off when the job is done", async () => {
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true });
    expect(response.status).toBe(200);
    expect(state.clearPinsForTask).toHaveBeenCalledWith("a");
  });

  it("still saves Done if the pins can't be cleared", async () => {
    state.clearPinsForTask.mockRejectedValue(new Error("db down"));
    const response = await request("PATCH", "/tasks/a", { task: "Job a", done: true });
    expect(response.status).toBe(200);
  });

  it("leaves pins alone for other edits", async () => {
    await request("PATCH", "/tasks/a", { task: "Job a", notes: "more" });
    expect(state.clearPinsForTask).not.toHaveBeenCalled();
  });
});
