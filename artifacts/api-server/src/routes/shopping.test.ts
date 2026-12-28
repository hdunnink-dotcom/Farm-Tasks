import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  store: { readShopping: vi.fn(), addShopping: vi.fn(), changeShopping: vi.fn(), findShopping: vi.fn(), markShopping: vi.fn() },
  listSheetTasks: vi.fn(),
  syncStockSheet: vi.fn(),
}));
vi.mock("../lib/farm-access", () => ({
  requireMember: state.requireMember, isMaster: (member: { role: string }) => member.role === "master",
  mayShop: (member: { role: string; shops?: boolean }) => member.role === "master" || member.shops === true,
}));
vi.mock("../lib/shopping-store", () => state.store);
vi.mock("../lib/stock-sync", () => ({ syncStockSheet: state.syncStockSheet }));
vi.mock("../lib/farm-sheet", () => ({ listSheetTasks: state.listSheetTasks }));

import router from "./shopping";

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

const KIT = { clerkId: "kit", displayName: "Kit", role: "worker", shops: false };
const LOU = { ...KIT, clerkId: "lou", displayName: "Lou", shops: true };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master" };
const row = (extra = {}) => ({
  id: "s1", productId: "", productName: "Gloves", status: "needed", note: "", raisedById: "kit", raisedByName: "Kit", source: "crew", amount: "2", shop: "Farm shop", neededBy: "",
  taskId: "", closedByName: "", createdAt: new Date("2026-12-28T01:00:00Z"), orderedAt: null, closedAt: null, unit: null, approved: null, ...extra,
});
const job = (id: string, extra = {}) => ({ id, task: `Job ${id}`, notes: "", location: "", link: "", group: "Orchards", reviewStatus: "approved", scheduledDates: ["2099-01-05"], assigneeIds: [], ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  state.requireMember.mockResolvedValue(KIT);
  state.listSheetTasks.mockResolvedValue([]);
  state.store.readShopping.mockResolvedValue({ rows: [row()], shops: ["Farm shop"] });
  state.store.addShopping.mockResolvedValue(row());
  state.store.changeShopping.mockResolvedValue(row());
  state.store.findShopping.mockResolvedValue(row());
  state.store.markShopping.mockResolvedValue(true);
});

describe("shopping list routes", () => {
  it("shows everyone the list, and who may tick things off", async () => {
    const crew = await request("GET", "/shopping");
    expect(crew.body).toMatchObject({ canShop: false, shops: ["Farm shop"], items: [{ name: "Gloves", mine: true, checkPortal: false, addedByName: "Kit" }] });
    state.requireMember.mockResolvedValue(LOU);
    expect((await request("GET", "/shopping")).body).toMatchObject({ canShop: true, items: [{ mine: false }] });
  });

  it("gives the job's day, and keeps the names of private jobs from the crew", async () => {
    state.store.readShopping.mockResolvedValue({ rows: [row({ taskId: "a" }), row({ id: "s2", taskId: "b" })], shops: [] });
    state.listSheetTasks.mockResolvedValue([job("a"), job("b", { group: "Yurts" })]);
    expect((await request("GET", "/shopping")).body.items).toMatchObject([{ by: "2099-01-05", taskName: "Job a" }, { by: "2099-01-05", taskName: "" }]);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("GET", "/shopping")).body.items[1]).toMatchObject({ taskName: "Job b" });
  });

  it("says when to check the BioGro portal", async () => {
    state.store.readShopping.mockResolvedValue({ rows: [
      row({ productId: "p1", unit: "L", approved: true }), row({ productId: "p2", unit: "kg", approved: false }), row({ productName: "Fish fertiliser" }),
    ], shops: [] });
    expect((await request("GET", "/shopping")).body.items.map((item: { checkPortal: boolean }) => item.checkPortal)).toEqual([false, true, true]);
  });

  it("lets anyone add, with a name", async () => {
    expect((await request("POST", "/shopping", { id: "s1", name: "Gloves", shop: "Farm shop", neededBy: "2027-01-05" })).status).toBe(200);
    expect(state.store.addShopping).toHaveBeenCalledWith(expect.objectContaining({ id: "s1", name: "Gloves", neededBy: "2027-01-05" }), { id: "kit", name: "Kit" });
    expect((await request("POST", "/shopping", { id: "s1", name: "  " })).status).toBe(400);
    expect((await request("POST", "/shopping", { id: "s1", name: "Gloves", neededBy: "soon" })).status).toBe(400);
  });

  it("only takes a job the member can find", async () => {
    state.listSheetTasks.mockResolvedValue([job("b", { group: "Yurts" })]);
    expect((await request("POST", "/shopping", { id: "s1", name: "Gloves", taskId: "b" })).status).toBe(404);
    expect(state.store.addShopping).not.toHaveBeenCalled();
  });

  it("only lets shoppers tick things off", async () => {
    for (const status of ["bought", "ordered", "needed"]) expect((await request("POST", "/shopping/s1/mark", { status })).status).toBe(403);
    expect(state.store.markShopping).not.toHaveBeenCalled();
    state.requireMember.mockResolvedValue(LOU);
    state.store.findShopping.mockResolvedValue(row({ productId: "p1" }));
    expect((await request("POST", "/shopping/s1/mark", { status: "bought", stockAmount: 20, at: "2026-12-27T01:00:00.000Z" })).status).toBe(204);
    expect(state.store.markShopping).toHaveBeenCalledWith("s1", { status: "bought", stockAmount: 20, at: new Date("2026-12-27T01:00:00.000Z") }, { id: "lou", name: "Lou" });
    expect(state.syncStockSheet).toHaveBeenCalledTimes(1);
  });

  it("never takes a time in the future", async () => {
    state.requireMember.mockResolvedValue(LOU);
    await request("POST", "/shopping/s1/mark", { status: "bought", at: "2099-01-01T00:00:00.000Z" });
    expect(state.store.markShopping.mock.calls[0]![1].at.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("lets people change or take off what they added, and nobody else's", async () => {
    expect((await request("PATCH", "/shopping/s1", { shop: "Hardware shop" })).status).toBe(200);
    expect((await request("POST", "/shopping/s1/mark", { status: "removed" })).status).toBe(204);
    state.store.findShopping.mockResolvedValue(row({ raisedById: "lou" }));
    expect((await request("PATCH", "/shopping/s1", { shop: "Hardware shop" })).status).toBe(403);
    expect((await request("POST", "/shopping/s1/mark", { status: "removed" })).status).toBe(403);
  });

  it("says when it is gone", async () => {
    state.requireMember.mockResolvedValue(LOU);
    state.store.findShopping.mockResolvedValue(null);
    expect((await request("POST", "/shopping/x/mark", { status: "bought" })).status).toBe(410);
    expect((await request("PATCH", "/shopping/x", { shop: "" })).status).toBe(410);
  });
});
