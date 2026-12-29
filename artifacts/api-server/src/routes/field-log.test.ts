import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  store: {
    readPlantings: vi.fn(), addPlantMark: vi.fn(), removePlantMark: vi.fn(), setReleaseFrom: vi.fn(),
    readTraps: vi.fn(), saveTrap: vi.fn(), removeTrap: vi.fn(), addTrapCheck: vi.fn(), findTrapCheck: vi.fn(), removeTrapCheck: vi.fn(),
    findPlantMark: vi.fn(), findTrap: vi.fn(), tellTick: vi.fn(), tellTickGone: vi.fn(), tellTrap: vi.fn(), tellTrapGone: vi.fn(), readFieldNews: vi.fn(), markFieldNewsSeen: vi.fn(),
  },
}));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role === "master", isHarnold: (member: { clerkId: string }) => member.clerkId === "harnold" }));
vi.mock("../lib/field-log-store", () => state.store);
vi.mock("../lib/planting-sheet", () => ({ readPlantingPlan: async () => ({ sheet: "failed", link: "https://example.com/sheet" }) }));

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
const LOU = { clerkId: "lou", displayName: "Lou", role: "master" };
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
  state.store.findPlantMark.mockResolvedValue({ id: "m1", byId: "kit" });
  state.store.findTrap.mockResolvedValue(null);
});

describe("planting ticks", () => {
  it("keeps what really went in, in whole plants, and only when something was planted", async () => {
    const counts = [{ name: "Carex secta", common: "pūrei", plants: 30 }];
    const send = (kind: string, list: unknown) => request("PUT", "/plantings/marks/m1", { ...tick, kind, counts: list });
    expect((await send("partPlanted", counts)).status).toBe(204);
    expect(state.store.addPlantMark).toHaveBeenLastCalledWith("m1", expect.objectContaining({ kind: "partPlanted", counts }), expect.anything());
    expect((await send("released", counts)).status).toBe(204);
    expect(state.store.addPlantMark).toHaveBeenLastCalledWith("m1", expect.objectContaining({ kind: "released", counts: [] }), expect.anything());
    for (const plants of [-1, 1.5, "30", 1_000_000]) expect((await send("planted", [{ ...counts[0], plants }])).status).toBe(400);
  });

  it("shows everyone the planting plan, and only managers the way to the sheet", async () => {
    expect(await request("GET", "/plantings/plan")).toEqual({ status: 200, body: { sheet: "failed", link: "https://example.com/sheet" } });
    state.requireMember.mockResolvedValue(KIT);
    expect(await request("GET", "/plantings/plan")).toEqual({ status: 200, body: { sheet: "failed", link: "" } });
  });

  it("lets everyone look and tick, take off only their own ticks, and only managers start a round", async () => {
    state.requireMember.mockResolvedValue(KIT);
    expect(await request("GET", "/plantings")).toEqual({ status: 200, body: { releaseFrom: "2026-09-01", marks: [] } });
    expect((await request("PUT", "/plantings/marks/m1", tick)).status).toBe(204);
    expect(state.store.addPlantMark).toHaveBeenCalledWith("m1", { placeId: "a", kind: "released", day: "2026-12-20", note: "", taskId: "", counts: [] }, { id: "kit", name: "Kit" });
    expect((await request("DELETE", "/plantings/marks/m1")).status).toBe(204);
    state.store.findPlantMark.mockResolvedValue({ id: "m2", byId: "lou" });
    expect((await request("DELETE", "/plantings/marks/m2")).status).toBe(403);
    expect((await request("PUT", "/plantings/round", { from: "2026-12-01" })).status).toBe(403);
    state.requireMember.mockResolvedValue(LOU);
    expect((await request("DELETE", "/plantings/marks/m1")).status).toBe(204);
    state.store.findPlantMark.mockResolvedValue(null);
    expect((await request("DELETE", "/plantings/marks/gone")).status).toBe(204);
    expect(state.store.removePlantMark).toHaveBeenCalledTimes(2);
    expect((await request("PUT", "/plantings/round", { from: "2026-12-01" })).status).toBe(204);
    expect(state.store.setReleaseFrom).toHaveBeenCalledWith("2026-12-01");
  });

  it("tells Harnold what others tick and take off, not what he does himself", async () => {
    state.requireMember.mockResolvedValue(KIT);
    await request("PUT", "/plantings/marks/m1", tick); await request("DELETE", "/plantings/marks/m1");
    expect(state.store.tellTick).toHaveBeenCalledWith("m1", { id: "kit", name: "Kit" });
    expect(state.store.tellTickGone).toHaveBeenCalledWith("m1", { id: "kit", name: "Kit" });
    // Read before the tick itself goes.
    expect(state.store.tellTickGone.mock.invocationCallOrder[0]).toBeLessThan(state.store.removePlantMark.mock.invocationCallOrder[0]!);
    state.requireMember.mockResolvedValue(HARNOLD);
    await request("PUT", "/plantings/marks/m1", tick); await request("DELETE", "/plantings/marks/m1"); await request("PUT", "/traps/t1", trap); await request("DELETE", "/traps/t1");
    expect(state.store.tellTick).toHaveBeenCalledTimes(1);
    expect(state.store.tellTickGone).toHaveBeenCalledTimes(1);
    expect(state.store.tellTrap).not.toHaveBeenCalled();
    expect(state.store.markFieldNewsSeen).toHaveBeenCalledWith("m1");
  });

  it("shows the news to Harnold only", async () => {
    state.store.readFieldNews.mockResolvedValue([{ id: "m1", what: "released", name: "Fern bank", day: "2026-12-20", note: "", byName: "Kit", at: "2026-12-20T00:00:00.000Z" }]);
    expect((await request("GET", "/field-news")).body.news).toMatchObject([{ id: "m1", what: "released", name: "Fern bank" }]);
    expect((await request("POST", "/field-news/m1/seen")).status).toBe(204);
    expect(state.store.markFieldNewsSeen).toHaveBeenCalledWith("m1");
    state.requireMember.mockResolvedValue(LOU);
    expect((await request("GET", "/field-news")).status).toBe(403);
    expect((await request("POST", "/field-news/m1/seen")).status).toBe(403);
  });

  it("takes no day that is still to come, by the farm's clock", async () => {
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-12-29" })).status).toBe(204);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-12-30" })).status).toBe(400);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, day: "2026-13-45" })).status).toBe(400);
    expect((await request("PUT", "/plantings/marks/m1", { ...tick, kind: "eaten" })).status).toBe(400);
  });
});

describe("traps", () => {
  it("lets everyone set traps, and the crew change and take away only their own", async () => {
    expect((await request("PUT", "/traps/t1", { ...trap, name: " " })).status).toBe(400);
    expect((await request("PUT", "/traps/t1", { ...trap, everyDays: 0 })).status).toBe(400);
    state.requireMember.mockResolvedValue(KIT);
    expect((await request("GET", "/traps")).body).toEqual({ traps: [] });
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(204);
    expect(state.store.saveTrap).toHaveBeenCalledWith("t1", { ...trap, note: "" }, { id: "kit", name: "Kit" });
    expect(state.store.tellTrap).toHaveBeenCalledWith("t1", { id: "kit", name: "Kit" });
    state.store.findTrap.mockResolvedValue({ id: "t1", byId: "kit" });
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(204);
    expect((await request("DELETE", "/traps/t1")).status).toBe(204);
    expect(state.store.tellTrapGone).toHaveBeenCalledWith("t1", { id: "kit", name: "Kit" });
    state.store.findTrap.mockResolvedValue({ id: "t1", byId: "lou" });
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(403);
    expect((await request("DELETE", "/traps/t1")).status).toBe(403);
    state.requireMember.mockResolvedValue(LOU);
    state.store.findTrap.mockResolvedValue({ id: "t1", byId: "kit" });
    expect((await request("PUT", "/traps/t1", trap)).status).toBe(204);
    expect((await request("DELETE", "/traps/t1")).status).toBe(204);
    expect(state.store.removeTrap).toHaveBeenCalledTimes(2);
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
