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
  writeBack: vi.fn(),
  members: [] as Array<Record<string, unknown>>,
}));

vi.mock("@workspace/db", () => ({
  db: { select: () => ({ from: async () => state.members }) },
  farmMembers: {},
}));

vi.mock("../lib/calendar-writeback", async (original) => ({
  ...(await original<object>()),
  writeBackToCalendar: state.writeBack,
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
    assigneeName: workerId === "kit" ? "Kit" : "Lou",
    repeatWeekly: false,
    reviewStatus,
    submittedById: workerId,
    submittedByName: workerId === "kit" ? "Kit" : "Lou",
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



const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };

describe("with the calendar link off", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.members = [
      { clerkId: "harnold", displayName: "Harnold", status: "active", invitationId: "" },
      { clerkId: "kit", displayName: "Kit", status: "active", invitationId: "" },
      { clerkId: "lou", displayName: "Lou", status: "revoked", invitationId: "" },
    ];
    state.tasks = [
      { ...task("cal", "kit", "approved", "Seaweed foliar"), source: "Google Calendar", calendarEventId: "ev1", calendarStart: "2026-12-22", scheduledDates: ["2026-12-22"], assigneeIds: ["kit"], assigneeNames: ["Kit"] },
      { ...task("old", "lou", "approved", "Fence check"), scheduledDates: ["2026-12-22"], calendarStart: "2026-12-22", assigneeIds: ["lou", "kit"], assigneeNames: ["Lou", "Kit"] },
    ];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.findTask.mockImplementation(async (id: string) => state.tasks.find((item) => item.id === id));
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.requireMember.mockResolvedValue(HARNOLD);
    state.updateTask.mockImplementation(async (taskId: string, changes: Record<string, unknown>) => {
      const current = state.tasks.find((item) => item.id === taskId);
      return current ? { ...current, ...changes } : undefined;
    });
  });

  it("gives an imported job two days without touching the calendar", async () => {
    const response = await request("PATCH", "/tasks/cal", { task: "Seaweed foliar", scheduledDates: ["2026-12-22", "2026-12-23"], baseUpdatedAt: "2026-08-30T00:00:00.000Z" });
    expect(response.status).toBe(200);
    expect(state.writeBack).not.toHaveBeenCalled();
    expect(state.updateTask).toHaveBeenCalledWith("cal", expect.objectContaining({ scheduledDates: ["2026-12-22", "2026-12-23"] }), undefined);
  });

  it("keeps a person who has left on a job when it is saved", async () => {
    const response = await request("PATCH", "/tasks/old", { task: "Fence check, top", assigneeIds: ["lou", "kit"], baseUpdatedAt: "2026-08-30T00:00:00.000Z" });
    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("old", expect.objectContaining({ assigneeIds: ["lou", "kit"], assigneeNames: ["Lou", "Kit"] }), undefined);
  });

  it("still refuses someone new who is not on the team", async () => {
    const response = await request("PATCH", "/tasks/old", { task: "Fence check", assigneeIds: ["kit", "sam"], baseUpdatedAt: "2026-08-30T00:00:00.000Z" });
    expect(response.status).toBe(400);
  });

  it("makes the next copy of an imported job set to repeat, as a normal job", async () => {
    const cal = state.tasks[0];
    Object.assign(cal, { recurrence: "weekly", repeatWeekly: true });
    state.createTask.mockImplementation(async (input: Record<string, unknown>) => input);
    const response = await request("PATCH", "/tasks/cal", { task: "Seaweed foliar", done: true, baseUpdatedAt: "2026-08-30T00:00:00.000Z" });
    expect(response.status).toBe(200);
    expect(state.createTask).toHaveBeenCalledWith(expect.objectContaining({
      id: "cal--weekly-2026-12-29", done: false, source: "Manual", calendarEventId: "", calendarRecurringEventId: "",
    }));
  });
});

