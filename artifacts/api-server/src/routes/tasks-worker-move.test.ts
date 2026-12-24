import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  saveNote: vi.fn(),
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
  recordCounts: vi.fn(),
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
  findSheetTask: vi.fn(),
  listSheetTasks: state.listTasks,
  listCompletionRecords: state.listCompletions,
  updateSheetTask: state.updateTask,
}));

vi.mock("../lib/spray-store", () => ({
  recordCounts: state.recordCounts,
}));

vi.mock("../lib/daily-plan", () => ({
  queueDailyPlanRefresh: vi.fn(),
}));

vi.mock("../lib/task-repository", () => ({
  readMutationReceipt: vi.fn(),
  writeMutationReceipt: vi.fn(),
}));

vi.mock("../lib/crew-notes", () => ({ listCrewNotes: async () => new Map(), saveCrewNote: state.saveNote }));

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

function job(id: string, dates: string[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...task(id, "kit", "approved", `Job ${id}`),
    assigneeName: "Kit",
    scheduledDates: dates,
    calendarStart: dates[0] ?? "",
    ...extra,
  };
}

describe("worker moves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-16T00:00:00.000Z") });
    state.tasks = [
      job("mulch", ["2026-12-17"]),
      job("spray", ["2026-12-17"], { fixedDate: true }),
      job("plant", ["2027-01-05", "2027-01-06", "2027-01-07"]),
      { ...job("fence", ["2026-12-17"]), assigneeId: "lou", assigneeIds: ["lou"], submittedById: "lou" },
      job("hedge", ["2026-12-14", "2026-12-16", "2026-12-23"]),
    ];
    state.listTasks.mockImplementation(async () => state.tasks);
    state.listAttachments.mockResolvedValue(new Map());
    state.listMoves.mockResolvedValue([]);
    state.recordCounts.mockResolvedValue(new Map());
    state.recordMove.mockImplementation(async (input: Record<string, unknown>) => ({ id: "move-1", ...input }));
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.isHarnold.mockReturnValue(false);
    state.requireMember.mockResolvedValue(WORKER);
    state.updateTask.mockImplementation(async (taskId: string, changes: Record<string, unknown>) => {
      const current = state.tasks.find((item) => item.id === taskId);
      if (!current) return undefined;
      const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
      const updated = { ...current, ...defined };
      state.tasks = state.tasks.map((item) => item.id === taskId ? updated : item);
      return updated;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lets a worker move their job to a later day and records the move", async () => {
    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", scheduledDates: ["2026-12-22"] });

    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith(
      "mulch",
      expect.objectContaining({ scheduledDates: ["2026-12-22"], calendarStart: "2026-12-22" }),
      undefined,
    );
    expect(state.recordMove).toHaveBeenCalledTimes(1);
    expect(state.recordMove).toHaveBeenCalledWith({
      taskId: "mulch",
      taskTitle: "Job mulch",
      movedById: "kit",
      movedByName: "Kit",
      fromDates: ["2026-12-17"],
      toDates: ["2026-12-22"],
    });
  });

  it("does not count unchanged dates sent with a tick as a move", async () => {
    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", done: true, scheduledDates: ["2026-12-17"] });

    expect(response.status).toBe(200);
    expect(response.body.done).toBe(true);
    expect(state.recordMove).not.toHaveBeenCalled();
  });

  it("refuses to move a fixed date job", async () => {
    const response = await request("PATCH", "/tasks/spray", { task: "Job spray", scheduledDates: ["2026-12-18"] });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("This job has a fixed date. Ask Harnold to move it.");
    expect(state.updateTask).not.toHaveBeenCalled();
  });

  it("shows how many spray records a job has", async () => {
    state.recordCounts.mockResolvedValue(new Map([["mulch", 2]]));

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", done: true });

    expect(response.body.sprayRecordCount).toBe(2);
  });

  it("still loads the job when the spray records cannot be read", async () => {
    state.recordCounts.mockRejectedValue(new Error("db down"));

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", done: true });

    expect(response.status).toBe(200);
    expect(response.body.sprayRecordCount).toBe(0);
  });

  it("does not let a worker change the spray mix", async () => {
    state.tasks = state.tasks.map((item) => item.id === "mulch" ? { ...item, mix: [{ id: "m1", productId: "", name: "Seaweed", amount: 1, unit: "L" }] } : item);

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", mix: [] });

    expect(response.status).toBe(200);
    expect(state.updateTask.mock.calls[0][1]).not.toHaveProperty("mix");
  });

  it("does not let a worker link a saved mix, and lets Harnold", async () => {
    const worker = await request("PATCH", "/tasks/mulch", { task: "Job mulch", mixId: "olive-foliar" });
    expect(worker.status).toBe(200);
    expect(state.updateTask.mock.calls[0][1]).not.toHaveProperty("mixId");
    state.requireMember.mockResolvedValue(HARNOLD);
    await request("PATCH", "/tasks/mulch", { task: "Job mulch", mixId: " olive-foliar " });
    expect(state.updateTask.mock.calls[1][1]).toMatchObject({ mixId: "olive-foliar" });
  });

  it("lets Harnold change the spray mix", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", mix: [{ id: "m1", productId: "", name: "Seaweed", amount: 1, unit: "L" }] });

    expect(response.status).toBe(200);
    expect(state.updateTask.mock.calls[0][1]).toMatchObject({ mix: [expect.objectContaining({ name: "Seaweed" })] });
  });

  it("refuses a past day", async () => {
    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", scheduledDates: ["2026-12-15"] });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Pick today or a later day.");
    expect(state.updateTask).not.toHaveBeenCalled();
  });

  it("moves one day of a multi-day job", async () => {
    const response = await request("PATCH", "/tasks/plant", {
      task: "Job plant",
      scheduledDates: ["2027-01-05", "2027-01-06", "2027-01-12"],
    });

    expect(response.status).toBe(200);
    expect(state.recordMove).toHaveBeenCalledWith(expect.objectContaining({
      fromDates: ["2027-01-05", "2027-01-06", "2027-01-07"],
      toDates: ["2027-01-05", "2027-01-06", "2027-01-12"],
    }));
  });

  describe("partly done", () => {
    const partly = (carryOn: string, more: Record<string, unknown> = {}) =>
      request("PATCH", "/tasks/hedge", { task: "Job hedge", partlyDone: { day: "2026-12-16", carryOn, note: "east side" }, ...more });

    it("carries the job on: past days and today go, later days stay, the new day is added", async () => {
      const response = await partly("2026-12-22");
      expect(response.status).toBe(200);
      expect(state.updateTask).toHaveBeenCalledWith("hedge", expect.objectContaining({ scheduledDates: ["2026-12-22", "2026-12-23"], calendarStart: "2026-12-22" }), undefined);
      expect(state.recordMove).toHaveBeenCalledWith({
        taskId: "hedge", taskTitle: "Job hedge", movedById: "kit", movedByName: "Kit", kind: "partly", note: "east side", workedDay: "2026-12-16",
        fromDates: ["2026-12-14", "2026-12-16", "2026-12-23"], toDates: ["2026-12-22", "2026-12-23"],
      });
    });

    it("leaves the days alone for Harnold and still tells him", async () => {
      const response = await partly("");
      expect(response.status).toBe(200);
      expect(state.updateTask.mock.calls[0][1].scheduledDates).toBeUndefined();
      expect(state.recordMove).toHaveBeenCalledWith(expect.objectContaining({ kind: "partly", fromDates: ["2026-12-14", "2026-12-16", "2026-12-23"], toDates: ["2026-12-14", "2026-12-16", "2026-12-23"] }));
    });

    it("works out the days itself, whatever days the phone sent", async () => {
      await partly("2026-12-22", { scheduledDates: ["2026-12-30"] });
      expect(state.updateTask).toHaveBeenCalledWith("hedge", expect.objectContaining({ scheduledDates: ["2026-12-22", "2026-12-23"] }), undefined);
    });

    it("keeps what's left as a crew note, and Harnold's own notes as they were", async () => {
      await partly("2026-12-22");
      expect(state.updateTask.mock.calls[0][1].notes).toBeUndefined();
      expect(state.saveNote).toHaveBeenCalledWith(expect.objectContaining({ taskId: "hedge", memberName: "Kit", text: "Partly done Wed 16 Dec. What's left: east side", seen: true }));
    });

    it("changes nothing when what's left can't be kept, so the phone sends it again", async () => {
      state.saveNote.mockRejectedValueOnce(new Error("db"));
      expect((await partly("2026-12-22")).status).toBeGreaterThanOrEqual(500);
      expect(state.updateTask).not.toHaveBeenCalled();
    });

    it("works out the next working day itself, so a stale phone adds no extra day", async () => {
      // Hedge already has Wed 23 ahead, so "next" carries on there; the phone's stale Thu 17 is ignored.
      const response = await partly("2026-12-17", { partlyDone: { day: "2026-12-16", carryOn: "2026-12-17", next: true, note: "" } });
      expect(response.status).toBe(200);
      expect(state.updateTask).toHaveBeenCalledWith("hedge", expect.objectContaining({ scheduledDates: ["2026-12-23"], calendarStart: "2026-12-23" }), undefined);
    });

    it("saves a partly done sent late from an offline phone instead of a conflict", async () => {
      const response = await partly("", { baseUpdatedAt: "2000-01-01T00:00:00.000Z", partlyDone: { day: "2026-12-16", carryOn: "2026-12-10", next: true, note: "late" } });
      expect(response.status).toBe(200);
      expect(state.recordMove).toHaveBeenCalledWith(expect.objectContaining({ kind: "partly", note: "late", toDates: ["2026-12-23"] }));
    });

    it("still refuses other stale edits sent with a partly done", async () => {
      const response = await partly("", { baseUpdatedAt: "2000-01-01T00:00:00.000Z", notes: "changed" });
      expect(response.status).toBe(409);
    });

    it("refuses a worked day that is not a real day or is after today", async () => {
      for (const day of ["2026-13-40", "2026-12-17"]) {
        const response = await request("PATCH", "/tasks/hedge", { task: "Job hedge", partlyDone: { day, carryOn: "", note: "" } });
        expect(response.status).toBe(400);
      }
      expect(state.updateTask).not.toHaveBeenCalled();
    });

    it("refuses a past day and a fixed date job", async () => {
      const past = await partly("2026-12-15");
      expect(past.status).toBe(400);
      expect(past.body.error).toBe("Pick today or a later day.");
      const fixed = await request("PATCH", "/tasks/spray", { task: "Job spray", partlyDone: { day: "2026-12-16", carryOn: "2026-12-22", note: "" } });
      expect(fixed.status).toBe(403);
      expect(fixed.body.error).toBe("This job has a fixed date.");
      expect(state.updateTask).not.toHaveBeenCalled();
    });

    it("keeps the job open", async () => {
      const response = await partly("2026-12-22", { done: true });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Partly done keeps the job open.");
    });

    it("needs no check when Harnold does it", async () => {
      state.requireMember.mockResolvedValue(HARNOLD);
      const response = await partly("2026-12-22");
      expect(response.status).toBe(200);
      expect(state.updateTask).toHaveBeenCalledWith("hedge", expect.objectContaining({ scheduledDates: ["2026-12-22", "2026-12-23"] }), undefined);
      expect(state.recordMove).not.toHaveBeenCalled();
    });
  });

  it("refuses adding a day", async () => {
    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", scheduledDates: ["2026-12-17", "2026-12-18"] });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Ask Harnold to add or remove days.");
  });

  it("keeps the existing refusal for a job that is not theirs", async () => {
    const response = await request("PATCH", "/tasks/fence", { task: "Job fence", scheduledDates: ["2026-12-18"] });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Workers can only update tasks assigned to them or awaiting their review.");
    expect(state.recordMove).not.toHaveBeenCalled();
  });

  it("does not record Harnold's own date changes", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", scheduledDates: ["2026-12-23"] });

    expect(response.status).toBe(200);
    expect(state.recordMove).not.toHaveBeenCalled();
  });

  it("still saves the move when recording it fails", async () => {
    state.recordMove.mockRejectedValue(new Error("db down"));

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", scheduledDates: ["2026-12-22"] });

    expect(response.status).toBe(200);
    expect(response.body.scheduledDates).toEqual(["2026-12-22"]);
  });

  it("ignores planner fields a worker sends", async () => {
    const response = await request("PATCH", "/tasks/mulch", {
      task: "Job mulch", done: true, fixedDate: true, doBy: "not a date", estimatedHours: 99, weatherNeed: "dry",
    });

    expect(response.status).toBe(200);
    const changes = state.updateTask.mock.calls[0]?.[1] as Record<string, unknown>;
    for (const field of ["fixedDate", "doBy", "estimatedHours", "weatherNeed"]) expect(changes).not.toHaveProperty(field);
  });

  it("lets Harnold set the planner fields", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);

    const response = await request("PATCH", "/tasks/mulch", {
      task: "Job mulch", fixedDate: true, doBy: "2026-12-23", estimatedHours: 3.1, weatherNeed: "dry",
    });

    expect(response.status).toBe(200);
    expect(state.updateTask).toHaveBeenCalledWith("mulch", expect.objectContaining({
      fixedDate: true, doBy: "2026-12-23", estimatedHours: 3, weatherNeed: "dry",
    }), undefined);
  });

  it("gives Harnold a plain error for bad hours", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);

    const response = await request("PATCH", "/tasks/mulch", { task: "Job mulch", estimatedHours: 30 });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Hours must be between 0.25 and 24.");
  });

  it("shows a pending move on the task list", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const move = {
      id: "move-1", taskId: "mulch", taskTitle: "Job mulch", movedById: "kit", movedByName: "Kit",
      fromDates: ["2026-12-17"], toDates: ["2026-12-22"], kind: "move", note: "", workedDay: "",
      createdAt: "2026-12-16T00:00:00.000Z", seenAt: null, undoneAt: null,
    };
    state.listMoves.mockResolvedValue([move]);

    const response = await request("GET", "/tasks");

    expect(response.status).toBe(200);
    expect(state.listMoves).toHaveBeenCalledWith({ unseenOnly: true, taskIds: ["mulch", "spray", "plant", "fence", "hedge"] });
    const tasks = response.body.tasks as Array<{ id: string; pendingMove: unknown }>;
    expect(tasks.find((item) => item.id === "mulch")?.pendingMove).toEqual(move);
    expect(tasks.find((item) => item.id === "spray")?.pendingMove).toBeNull();
  });
});
