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
  method: "GET" | "POST" | "PATCH",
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



const WORKER = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };

function move(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id, taskId: "mulch", taskTitle: "Job mulch", movedById: "kit", movedByName: "Kit",
    fromDates: ["2026-12-17"], toDates: ["2026-12-22"], kind: "move", note: "", workedDay: "", createdAt: "2026-12-16T01:00:00.000Z",
    seenAt: null, undoneAt: null, ...extra,
  };
}

describe("Harnold's moves list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.tasks = [{ ...task("mulch", "kit", "approved", "Job mulch"), scheduledDates: ["2026-12-22"], calendarStart: "2026-12-22" }];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.findTask.mockImplementation(async (id: string) => state.tasks.find((item) => item.id === id));
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.requireMember.mockResolvedValue(HARNOLD);
    state.updateTask.mockImplementation(async (taskId: string, changes: Record<string, unknown>) => {
      const current = state.tasks.find((item) => item.id === taskId);
      if (!current) return undefined;
      const updated = { ...current, ...changes };
      state.tasks = state.tasks.map((item) => item.id === taskId ? updated : item);
      return updated;
    });
  });

  it("is for Harnold only", async () => {
    state.requireMember.mockResolvedValue(WORKER);
    for (const [method, path] of [["GET", "/tasks/moves"], ["POST", "/tasks/moves/move-1/seen"], ["POST", "/tasks/moves/move-1/undo"]] as const) {
      const response = await request(method, path);
      expect(response.status).toBe(403);
      expect(response.body.error).toBe("Only Harnold can see moves.");
    }
    expect(state.listMoves).not.toHaveBeenCalled();
    expect(state.updateTask).not.toHaveBeenCalled();
  });

  it("lists unseen moves with the count", async () => {
    state.listMoves.mockResolvedValue([move("move-2"), move("move-1")]);

    const response = await request("GET", "/tasks/moves?unseen=true");

    expect(response.status).toBe(200);
    expect(state.listMoves).toHaveBeenCalledWith({ unseenOnly: true });
    expect((response.body.moves as Array<{ id: string }>).map((item) => item.id)).toEqual(["move-2", "move-1"]);
    expect(response.body.unseenCount).toBe(2);
  });

  it("counts only unseen moves in the full list", async () => {
    state.listMoves.mockResolvedValue([move("move-2"), move("move-1", { seenAt: "2026-12-16T02:00:00.000Z" })]);

    const response = await request("GET", "/tasks/moves?unseen=false");

    expect(state.listMoves).toHaveBeenCalledWith({ unseenOnly: false });
    expect(response.body.unseenCount).toBe(1);
  });

  it("marks a move seen", async () => {
    state.markSeen.mockResolvedValue(move("move-1", { seenAt: "2026-12-16T02:00:00.000Z" }));

    const response = await request("POST", "/tasks/moves/move-1/seen");

    expect(response.status).toBe(200);
    expect(state.markSeen).toHaveBeenCalledWith("move-1");
    expect(response.body.seenAt).toBe("2026-12-16T02:00:00.000Z");
  });

  it("gives 404 for an unknown move", async () => {
    state.markSeen.mockResolvedValue(null);
    state.findMove.mockResolvedValue(null);

    expect((await request("POST", "/tasks/moves/nope/seen")).status).toBe(404);
    expect((await request("POST", "/tasks/moves/nope/undo")).status).toBe(404);
  });

  it("moves the job back to its old days", async () => {
    state.findMove.mockResolvedValue(move("move-1"));
    state.markUndone.mockResolvedValue(move("move-1", { undoneAt: "2026-12-16T02:00:00.000Z" }));

    const response = await request("POST", "/tasks/moves/move-1/undo");

    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("mulch", expect.objectContaining({
      scheduledDates: ["2026-12-17"],
      calendarStart: "2026-12-17",
    }));
    expect(state.markUndone).toHaveBeenCalledWith("move-1");
    expect(response.body.scheduledDates).toEqual(["2026-12-17"]);
  });

  it("refuses to undo when the job changed after the move", async () => {
    state.tasks = [{ ...state.tasks[0], scheduledDates: ["2026-12-23"], calendarStart: "2026-12-23" }];
    state.findMove.mockResolvedValue(move("move-1"));

    const response = await request("POST", "/tasks/moves/move-1/undo");

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("This job changed after the move. Check it and move it by hand.");
    expect(state.updateTask).not.toHaveBeenCalled();
    expect(state.markUndone).not.toHaveBeenCalled();
  });

  it("refuses to undo twice", async () => {
    state.findMove.mockResolvedValue(move("move-1", { undoneAt: "2026-12-16T02:00:00.000Z" }));

    const response = await request("POST", "/tasks/moves/move-1/undo");

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("Already moved back.");
    expect(state.updateTask).not.toHaveBeenCalled();
  });
});
