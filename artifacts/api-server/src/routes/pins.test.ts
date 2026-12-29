import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  isMaster: vi.fn(),
  findTask: vi.fn(),
  setPin: vi.fn(),
  clearPin: vi.fn(),
  listPins: vi.fn(),
  listTasks: vi.fn(),
}));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster }));
vi.mock("../lib/farm-sheet", () => ({ findSheetTask: state.findTask, listSheetTasks: state.listTasks }));
vi.mock("../lib/task-pins", () => ({ setPin: state.setPin, clearPin: state.clearPin, listPins: state.listPins }));

import router from "./pins";

async function request(method: "GET" | "PUT" | "DELETE", path: string, body?: unknown) {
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

function job(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, task: `Job ${id}`, done: false, reviewStatus: "approved", assigneeId: "kit", assigneeIds: ["kit"],
    subtasks: [{ id: "s1", title: "One", done: true }, { id: "s2", title: "Two", done: false }], ...extra,
  };
}

describe("pins", () => {
  const tasks = [job("a"), job("b"), job("lou", { assigneeId: "lou", assigneeIds: ["lou"] }), job("wait", { reviewStatus: "pending" }), job("mine", { reviewStatus: "pending", submittedById: "kit" }), job("done", { done: true })];

  beforeEach(() => {
    vi.clearAllMocks();
    state.requireMember.mockResolvedValue(KIT);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.findTask.mockImplementation(async (id: string) => tasks.find((task) => task.id === id));
    state.listTasks.mockResolvedValue(tasks);
    state.setPin.mockImplementation(async (memberId: string, memberName: string, { id: taskId }: { id: string }) => ({
      memberId, memberName, taskId, pinnedAt: "2026-12-17T20:00:00.000Z",
    }));
  });

  it("pins a worker's own job", async () => {
    const response = await request("PUT", "/pins/me", { taskId: "a" });
    expect(response.status).toBe(200);
    expect(state.setPin).toHaveBeenCalledWith("kit", "Kit", expect.objectContaining({ id: "a" }));
    expect(response.body).toMatchObject({ memberId: "kit", taskId: "a", stepsDone: 1, stepsTotal: 2 });
  });

  it("stops a worker pinning someone else's job", async () => {
    const response = await request("PUT", "/pins/me", { taskId: "lou" });
    expect(response.status).toBe(403);
    expect(response.body.error).toBe("You can only pin your own jobs.");
    expect(state.setPin).not.toHaveBeenCalled();
  });

  it("lets Harnold pin any job", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/pins/me", { taskId: "lou" });
    expect(response.status).toBe(200);
  });

  it("won't pin a job that is waiting or done", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    for (const taskId of ["wait", "done"]) {
      const response = await request("PUT", "/pins/me", { taskId });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("This job can't be pinned.");
    }
  });

  it("lets the person who started a waiting job pin it (Doing it now)", async () => {
    const response = await request("PUT", "/pins/me", { taskId: "mine" });
    expect(response.status).toBe(200);
    expect(state.setPin).toHaveBeenCalledWith("kit", "Kit", expect.objectContaining({ id: "mine" }));
  });

  it("gives 404 for a missing job", async () => {
    const response = await request("PUT", "/pins/me", { taskId: "nope" });
    expect(response.status).toBe(404);
  });

  it("lists who is on what with step counts", async () => {
    state.listPins.mockResolvedValue([{ memberId: "kit", memberName: "Kit", taskId: "a", pinnedAt: "2026-12-17T20:00:00.000Z" }]);
    const response = await request("GET", "/pins");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Job a", pinnedAt: "2026-12-17T20:00:00.000Z", stepsDone: 1, stepsTotal: 2 }]);
  });

  it("unpins", async () => {
    const response = await request("DELETE", "/pins/me");
    expect(response.status).toBe(204);
    expect(state.clearPin).toHaveBeenCalledWith("kit");
  });
});
