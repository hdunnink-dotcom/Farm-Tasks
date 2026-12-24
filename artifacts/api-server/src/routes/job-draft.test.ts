import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn(), farm: vi.fn(), draft: vi.fn() }));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role === "master", isHarnold: (member: { clerkId: string }) => member.clerkId === "boss" }));
vi.mock("../lib/job-draft", () => ({ draftFarm: state.farm, draftJob: state.draft }));

import router from "./job-draft";

async function send(body: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.log = { error: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}/tasks/draft`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const job = {
  task: "Fix the gate", group: "Property & Grounds", workType: "Fence repair", placeIds: [], location: "", latitude: null, longitude: null, assigneeIds: ["kit"], assigneeNames: ["Kit"],
  scheduledDates: ["2026-12-29"], calendarStart: "2026-12-29", estimatedHours: 2, urgency: "Medium", recurrence: "none", steps: ["Take the drill"], notes: "", weatherNeed: "", doBy: "",
};

beforeEach(() => {
  vi.resetAllMocks();
  state.requireMember.mockResolvedValue({ clerkId: "kit", role: "worker" });
  state.farm.mockResolvedValue({ today: "2026-12-28" });
  state.draft.mockResolvedValue({ draft: job, checks: ["Day picked"], question: "", filledBy: "claude" });
});

describe("the job bot", () => {
  it("gives back a filled in job with its steps", async () => {
    const result = await send({ text: " fix the gate " });
    expect(result).toMatchObject({ status: 200, body: { checks: ["Day picked"], draft: { task: "Fix the gate", subtasks: [{ title: "Take the drill", done: false }] } } });
    expect(state.draft).toHaveBeenCalledWith("fix the gate", { today: "2026-12-28" }, undefined);
  });

  it("only looks at the crew member's own farm, and the whole farm for Harnold", async () => {
    await send({ text: "x" });
    expect(state.farm).toHaveBeenLastCalledWith("kit", false);
    state.requireMember.mockResolvedValue({ clerkId: "boss", role: "master" });
    await send({ text: "x" });
    expect(state.farm).toHaveBeenLastCalledWith(undefined, false);
    // Another manager sees the whole farm, but not who is on leave.
    state.requireMember.mockResolvedValue({ clerkId: "second", role: "master" });
    await send({ text: "x" });
    expect(state.farm).toHaveBeenLastCalledWith(undefined, true);
  });

  it("passes the answer to its question on", async () => {
    await send({ text: "release", question: "Which gully?", answer: " One " });
    expect(state.draft).toHaveBeenCalledWith("release", expect.anything(), { question: "Which gully?", answer: "One" });
  });

  it("needs words, and says so when it fails", async () => {
    expect((await send({ text: "  " })).status).toBe(400);
    state.farm.mockRejectedValue(new Error("db"));
    expect((await send({ text: "x" })).body.error).toContain("fill it in yourself");
  });
});
