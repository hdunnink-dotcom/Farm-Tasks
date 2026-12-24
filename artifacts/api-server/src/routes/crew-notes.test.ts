import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn(), findTask: vi.fn(), save: vi.fn(), listNew: vi.fn(), markSeen: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: {}, farmTaskNotes: {} }));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role === "master" }));
vi.mock("../lib/farm-sheet", () => ({ findSheetTask: state.findTask, listSheetTasks: async () => [] }));
vi.mock("../lib/crew-notes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/crew-notes")>()),
  saveCrewNote: state.save, newCrewNotes: state.listNew, markCrewNoteSeen: state.markSeen,
}));

import { noteTime } from "../lib/crew-notes";
import router from "./crew-notes";

async function request(method: string, path: string, body?: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.log = { error: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const kit = { clerkId: "kit", displayName: "Kit", role: "worker" };
const boss = { clerkId: "boss", displayName: "Sam", role: "master" };
const job = { id: "job", task: "Mow", reviewStatus: "approved", assigneeIds: ["kit"], mix: [] };
const NOTE = { id: "note-0001", text: " Gate is broken " };

beforeEach(() => {
  vi.resetAllMocks();
  state.requireMember.mockResolvedValue(kit);
  state.findTask.mockResolvedValue(job);
  state.save.mockImplementation(async ({ writtenAt, seen: _seen, ...note }) => ({ ...note, createdAt: writtenAt.toISOString() }));
});

describe("crew notes", () => {
  it("are kept with the writer, and wait for Harnold", async () => {
    const saved = await request("POST", "/tasks/job/notes", NOTE);
    expect(saved).toMatchObject({ status: 200, body: { taskId: "job", taskTitle: "Mow", memberName: "Kit", text: "Gate is broken" } });
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ memberId: "kit", seen: false }));
  });

  it("only go on jobs the writer can see", async () => {
    state.findTask.mockResolvedValue({ ...job, assigneeIds: ["lou"] });
    expect((await request("POST", "/tasks/job/notes", NOTE)).status).toBe(404);
    state.findTask.mockResolvedValue({ ...job, assigneeIds: ["lou"], mix: [{}] });
    expect((await request("POST", "/tasks/job/notes", NOTE)).status).toBe(200);
    state.findTask.mockResolvedValue({ ...job, assigneeIds: ["lou"] });
    state.requireMember.mockResolvedValue(boss);
    expect((await request("POST", "/tasks/job/notes", NOTE)).status).toBe(200);
    expect(state.save).toHaveBeenLastCalledWith(expect.objectContaining({ seen: true }));
  });

  it("need words, and an id that is not someone else's", async () => {
    expect((await request("POST", "/tasks/job/notes", { ...NOTE, text: "  " })).status).toBe(400);
    state.save.mockResolvedValue(null);
    expect((await request("POST", "/tasks/job/notes", NOTE)).status).toBe(409);
  });

  it("are checked by Harnold only", async () => {
    expect((await request("GET", "/tasks/notes/new")).status).toBe(403);
    expect((await request("POST", "/tasks/notes/n1/seen")).status).toBe(403);
    state.requireMember.mockResolvedValue(boss);
    state.listNew.mockResolvedValue([]);
    state.markSeen.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await request("GET", "/tasks/notes/new")).body).toEqual({ notes: [] });
    expect((await request("POST", "/tasks/notes/n1/seen")).status).toBe(204);
    expect((await request("POST", "/tasks/notes/n1/seen")).status).toBe(404);
  });

  it("keep the time they were written, unless the phone's clock makes no sense", () => {
    const now = new Date("2026-12-24T03:00:00Z");
    expect(noteTime("2026-12-23T20:00:00Z", now)).toEqual(new Date("2026-12-23T20:00:00Z"));
    for (const odd of [undefined, "x", "2026-12-25T00:00:00Z", "2020-01-01T00:00:00Z"]) expect(noteTime(odd, now)).toEqual(now);
  });

  it("find an imported calendar job whose id has escape codes in it", async () => {
    state.findTask.mockImplementation(async (id: string) => id === "cal%3A1%40g" ? { ...job, id } : null);
    expect((await request("POST", "/tasks/cal%3A1%40g/notes", NOTE)).status).toBe(200);
  });
});
