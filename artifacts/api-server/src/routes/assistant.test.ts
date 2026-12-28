import express from "express";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ request: vi.fn(), event: vi.fn(), scan: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: {}, farmMembers: {} }));
vi.mock("../lib/farm-access", () => ({ requireMember: async () => ({ clerkId: "kit", role: "master", displayName: "Kit" }), isMaster: () => true, currentMember: vi.fn(), authDisabled: () => false }));
vi.mock("../lib/planner-tools", () => ({ callPlannerTool: vi.fn(), plannerToolNames: new Set(), plannerTools: [] }));
vi.mock("../lib/claude-connector-oauth", () => ({}));
vi.mock("../lib/claude-task-planner", () => ({ createTaskRequest: state.request, prepareEvent: state.event, scanTaskSources: state.scan }));

import router from "./assistant";

async function send(path: string, body: unknown = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.log = { error: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}/assistant/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as { error: string } };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const everywhere = [
  ["task-request", { request: "Fix the gate", requestId: "web-12345678" }, state.request],
  ["events", { title: "Open day", date: "2099-01-01" }, state.event],
  ["scan", {}, state.scan],
] as const;
beforeEach(() => { vi.resetAllMocks(); });

it("says why when the Claude account is out of credit", async () => {
  for (const [path, body, call] of everywhere) {
    call.mockRejectedValueOnce(new Error("400 Your credit balance is too low to access the Anthropic API."));
    expect(await send(path, body)).toEqual({ status: 502, body: { error: expect.stringMatching(/^The bot's Claude account is out of credit\./) } });
  }
});

it("keeps other faults general", async () => {
  for (const [path, body, call] of everywhere) {
    call.mockRejectedValueOnce(new Error("secret detail"));
    const answer = await send(path, body);
    expect(answer.status).toBe(502);
    expect(answer.body.error).not.toMatch(/credit|secret/);
  }
});
