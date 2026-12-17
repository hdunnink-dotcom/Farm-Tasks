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
  hours: vi.fn(),
}));

vi.mock("../lib/work-entries", async (original) => ({
  ...(await original<object>()),
  listWorkedHours: state.hours,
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



const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };
const KIT = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const line = { id: "m1", productId: "p1", name: "Sea tonic", amount: 2, unit: "L" };

describe("GET /spray-plan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.tasks = [
      { ...task("s1", "lou", "approved", "Seaweed on the top rows"), mix: [line] },
      { ...task("s2", "kit", "approved", "Fish on the bottom rows"), mix: [line] },
      { ...task("mow", "lou", "approved", "Mow the orchard") },
      { ...task("wait", "lou", "pending", "Copper on the pears"), mix: [line] },
    ];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.hours.mockResolvedValue(new Map([["s1", [{ memberId: "lou", memberName: "Lou", date: "2026-12-16", hours: 2.5 }]]]));
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
  });

  it("gives crew every approved spray, with who did it but not their hours", async () => {
    state.requireMember.mockResolvedValue(KIT);
    const response = await request("GET", "/spray-plan");
    expect(response.status).toBe(200);
    const body = response.body as { tasks: Array<{ id: string; workedHours: Array<{ memberName: string; hours: number }> }> };
    expect(body.tasks.map((item) => item.id)).toEqual(["s1", "s2"]);
    expect(body.tasks[0].workedHours).toEqual([{ memberId: "lou", memberName: "Lou", date: "2026-12-16", hours: 0 }]);
  });

  it("gives Harnold the hours too", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("GET", "/spray-plan");
    const body = response.body as { tasks: Array<{ id: string; workedHours: Array<{ hours: number }> }> };
    expect(body.tasks.map((item) => item.id)).toEqual(["s1", "s2"]);
    expect(body.tasks[0].workedHours[0].hours).toBe(2.5);
  });
});
