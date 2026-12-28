import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  store: {
    readPlantings: vi.fn(), addPlantMark: vi.fn(), removePlantMark: vi.fn(), setReleaseFrom: vi.fn(),
    readTraps: vi.fn(), saveTrap: vi.fn(), removeTrap: vi.fn(), addTrapCheck: vi.fn(), findTrapCheck: vi.fn(), removeTrapCheck: vi.fn(),
  },
}));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role === "master" }));
vi.mock("../lib/field-log-store", () => state.store);

import router from "./field-log";

async function request(method: string, path: string, body?: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.log = { error: vi.fn(), warn: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  const address = server.address() as { port: number };
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
}

const KIT = { clerkId: "kit", displayName: "Kit", role: "worker" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master" };
const tick = { placeId: "a", kind: "released", day: "2026-12-20" };
const trap = { name: "1", kind: "Rat and stoat trap", latitude: -41.2, longitude: 172.9, everyDays: 14, setDay: "2026-12-01" };
const check = { trapId: "t1", day: "2026-12-20", caught: "Rat", count: 2 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T20:00:00Z") });
  state.requireMember.mockResolvedValue(HARNOLD);
  state.store.readPlantings.mockResolvedValue({ releaseFrom: "2026-09-01", marks: [] });
  state.store.readTraps.mockResolvedValue([]);
  state.store.addTrapCheck.mockResolvedValue(true);
  state.store.findTrapCheck.mockResolvedValue({ id: "c1", byId: "kit" });
});

describe("planting ticks", () => {
  it("lets everyone look, and only managers tick, take off and start a round", async () => {
    state.requireMember.mockResolvedValue(KIT);
    expect(await request("GET", "/plantings")).toEqual({ status: 200, body: { releaseFrom: "2026-09-01", marks: [] } });
    expect((await request("PUT", "/plantings/marks/m1", tick)).status).toBe(403);
    expect((await request("DELETE", "/plantings/marks/m1")).status).toBe(403);
    expect((await request("PUT", "/plantings/round", { from: "2026-12-01" })).status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/plantings/marks/m1", tick)).status).toBe(204);
    expect(state.store.addPlantMark).toHaveBeenCalledWith("m1", { placeId: "a", kind: "released", day: "2026-12-20", note: "", taskId: "" }, { id: "harnold", name: "Harnold" });
    expect((await request("DELETE", "/plantings/marks/m1")).status).toBe(204);
    expect((await request("PUT", "/plantings/round", { from: "2026-12-01" })).status).toBe(204);
    expect(state.store.setReleaseFrom).toHaveBeenCalledWith("2026-12-01");
  });

  it("takes no day that is still to come, by the farm's clock", async () => {
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-12-29" })).status).toBe(204);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-12-30" })).status).toBe(400);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-13-45" })).status).toBe(400);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, kind: "eaten" })).status).toBe(400);
  });
});

describe("traps", () => {
  it("lets managers set, change and take away traps", async () => {
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(204);
    expect(state.store.saveTrap).toHaveBeenCalledWith("t1", { ...trap, note: "" });
    expect((await request("PUT", "/traps/t1", { ...trap, name: " " })).status).toBe(400);
    expect((await request("PUT", "/traps/t1", { ...trap, everyDays: 0 })).status).toBe(400);
    expect((await request("DELETE", "/traps/t1")).status).toBe(204);
    state.requireMember.mockResolvedValue(KIT);
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(403);
    expect((await request("DELETE", "/traps/t1")).status).toBe(403);
    expect((await request("GET", "/traps")).body).toEqual({ traps: [] });
  });

  it("lets everyone log a check, and says when the trap is not here yet", async () => {
    state.requireMember.mockResolvedValue(KIT);
    expect((await request("PUT", "/trap-checks/c1", check)).status).toBe(204);
    expect(state.store.addTrapCheck).toHaveBeenCalledWith("c1", "t1", { day: "2026-12-20", caught: "Rat", count: 2, newBait: false, note: "" }, { id: "kit", name: "Kit" });
    state.store.addTrapCheck.mockResolvedValue(false);
    expect((await request("PUT", "/trap-checks/c1", check)).status).toBe(404);
    expect((await request("PUT", "/trap-checks/c1", { ...check, day: "2027-01-05" })).status).toBe(400);
  });

  it("counts one when no number was given, and none for an empty trap", async () => {
    await request("PUT", "/trap-checks/c1", { ...check, count: undefined });
    expect(state.store.addTrapCheck.mock.lastCall?.[2]).toMatchObject({ caught: "Rat", count: 1 });
    await request("PUT", "/trap-checks/c1", { ...check, caught: " ", count: 4 });
    expect(state.store.addTrapCheck.mock.lastCall?.[2]).toMatchObject({ caught: "", count: 0 });
  });

  it("lets the crew take off only their own checks", async () => {
    state.requireMember.mockResolvedValue(KIT);
    expect((await request("DELETE", "/trap-checks/c1")).status).toBe(204);
    state.store.findTrapCheck.mockResolvedValue({ id: "c1", byId: "lou" });
    expect((await request("DELETE", "/trap-checks/c1")).status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("DELETE", "/trap-checks/c1")).status).toBe(204);
    // Gone already: nothing left to do.
    state.store.findTrapCheck.mockResolvedValue(null);
    expect((await request("DELETE", "/trap-checks/c1")).status).toBe(204);
  });
});
