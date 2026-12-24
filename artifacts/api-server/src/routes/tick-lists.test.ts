import express from "express";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn(), list: vi.fn(), save: vi.fn(), remove: vi.fn(), tick: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: {}, farmTaskNotes: {} }));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isHarnold: (member: { role: string }) => member.role === "master" }));
vi.mock("../lib/tick-lists", () => ({ listTickLists: state.list, saveTickList: state.save, deleteTickList: state.remove, setTick: state.tick }));

import router from "./tick-lists";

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
const LIST = { name: " Machines ", every: "week", lines: ["Oil", " "], memberIds: [] };
const TICK = "/lists/list-0001/lines/a/tick";

beforeEach(() => { vi.resetAllMocks(); state.requireMember.mockResolvedValue(kit); });

it("lets only Harnold change lists", async () => {
  for (const role of ["worker", "manager"]) {
    state.requireMember.mockResolvedValue({ ...kit, role });
    expect((await request("PUT", "/lists/list-0001", LIST)).status).toBe(403);
    expect((await request("DELETE", "/lists/list-0001")).status).toBe(403);
  }
  state.requireMember.mockResolvedValue(boss);
  expect((await request("PUT", "/lists/list-0001", LIST)).status).toBe(204);
  expect(state.save).toHaveBeenCalledExactlyOnceWith("list-0001", { name: "Machines", every: "week", lines: ["Oil"], memberIds: [] });
  expect((await request("PUT", "/lists/list-0001", { ...LIST, lines: [" "] })).status).toBe(400);
});

it("shows the crew their own lists, and Harnold all", async () => {
  state.list.mockResolvedValue([]);
  await request("GET", "/lists");
  state.requireMember.mockResolvedValue(boss);
  expect(await request("GET", "/lists")).toMatchObject({ status: 200, body: { lists: [] } });
  expect(state.list.mock.calls).toEqual([["kit", false], ["boss", true]]);
});

it("saves a tick for the one signed in, and says why when it can't", async () => {
  state.tick.mockResolvedValue("saved");
  expect((await request("PUT", TICK, { period: "2026-12-07", done: true, memberId: "lou" })).status).toBe(204);
  expect(state.tick).toHaveBeenCalledWith(expect.objectContaining({ listId: "list-0001", lineId: "a", period: "2026-12-07", done: true, memberId: "kit", memberName: "Kit" }), false);
  for (const [result, status] of [["gone", 410], ["notYours", 403], ["closed", 409]] as const) {
    state.tick.mockResolvedValue(result);
    expect((await request("PUT", TICK, { period: "2026-12-07", done: true })).status).toBe(status);
  }
  expect((await request("PUT", TICK, { done: true })).status).toBe(400);
});
