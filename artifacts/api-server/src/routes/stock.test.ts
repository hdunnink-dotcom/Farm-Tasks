import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  isMaster: vi.fn(),
  mayShop: vi.fn(),
  store: {
    listStock: vi.fn(), setStock: vi.fn(), takeOff: vi.fn(), raiseFlag: vi.fn(),
    orderFlag: vi.fn(), arriveFlag: vi.fn(), closeFlag: vi.fn(),
  },
  syncStockSheet: vi.fn(),
}));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster, mayShop: state.mayShop }));
vi.mock("../lib/stock-store", () => state.store);
vi.mock("../lib/stock-sync", () => ({ syncStockSheet: state.syncStockSheet }));

import router from "./stock";

async function request(method: "GET" | "PUT" | "POST", path: string, body?: unknown) {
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
const LIST = {
  items: [{ productId: "p1", name: "Sea tonic", unit: "L", onHand: 12, lowAt: 5, low: false }],
  flags: [],
};
const FLAG = { id: "f1", productId: "p1", productName: "Sea tonic", status: "needed", note: "Last drum", raisedByName: "Kit", source: "crew", createdAt: "2026-12-17T01:00:00.000Z", orderedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
  state.mayShop.mockImplementation((member: { role: string; shops?: boolean }) => member.role === "master" || member.shops === true);
  state.requireMember.mockResolvedValue(KIT);
  state.store.listStock.mockResolvedValue(LIST);
  state.store.setStock.mockResolvedValue(true);
  state.store.takeOff.mockResolvedValue(undefined);
  state.store.raiseFlag.mockResolvedValue(FLAG);
  state.store.orderFlag.mockResolvedValue(true);
  state.store.arriveFlag.mockResolvedValue(true);
  state.store.closeFlag.mockResolvedValue(true);
});

describe("stock routes", () => {
  it("lets any member see stock", async () => {
    const response = await request("GET", "/stock");
    expect(response.status).toBe(200);
    expect(response.body.items[0]).toMatchObject({ name: "Sea tonic", onHand: 12 });
  });

  it("only lets Harnold change counts and the To order list", async () => {
    expect((await request("PUT", "/stock/p1", { onHand: 3, lowAt: 1 })).status).toBe(403);
    expect((await request("POST", "/stock/flags/f1/ordered")).status).toBe(403);
    expect((await request("POST", "/stock/flags/f1/arrived", { amount: 10 })).status).toBe(403);
    expect((await request("POST", "/stock/flags/f1/close")).status).toBe(403);
    expect(state.store.setStock).not.toHaveBeenCalled();
    expect(state.store.orderFlag).not.toHaveBeenCalled();
    expect(state.store.arriveFlag).not.toHaveBeenCalled();
    expect(state.store.closeFlag).not.toHaveBeenCalled();
  });

  it("lets whoever does the shopping look after orders, not the counts", async () => {
    state.requireMember.mockResolvedValue({ ...KIT, shops: true });
    expect((await request("POST", "/stock/flags/f1/arrived", { amount: 10 })).status).toBe(200);
    expect((await request("PUT", "/stock/p1", { onHand: 3, lowAt: 1 })).status).toBe(403);
  });

  it("saves Harnold's count and low level", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PUT", "/stock/p1", { onHand: 3, lowAt: 1 });
    expect(response.status).toBe(200);
    expect(state.store.setStock).toHaveBeenCalledWith("p1", { onHand: 3, lowAt: 1 }, { id: "harnold", name: "Harnold" });
  });

  it("lets the crew take off what they used on a job", async () => {
    const response = await request("POST", "/stock/use", { taskId: "j7", items: [{ productId: "p1", amount: 500, unit: "mL" }] });
    expect(response.status).toBe(200);
    expect(state.store.takeOff).toHaveBeenCalledWith([{ productId: "p1", amount: 500, unit: "mL" }], "used", { taskId: "j7", recordId: "" }, { id: "kit", name: "Kit" });
  });

  it("refuses stock used with no lines", async () => {
    expect((await request("POST", "/stock/use", { taskId: "j7", items: [] })).status).toBe(400);
    expect(state.store.takeOff).not.toHaveBeenCalled();
  });

  it("lets the crew say a product is running low", async () => {
    const response = await request("POST", "/stock/p1/low", { note: "Last drum" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: "f1", status: "needed" });
    expect(state.store.raiseFlag).toHaveBeenCalledWith("p1", "Last drum", { id: "kit", name: "Kit" }, "crew");
  });

  it("refuses a running low note over 300 characters", async () => {
    expect((await request("POST", "/stock/p1/low", { note: "a".repeat(301) })).status).toBe(400);
  });

  it("says when the product or flag is not there", async () => {
    state.store.raiseFlag.mockResolvedValue(null);
    expect((await request("POST", "/stock/nope/low", { note: "" })).status).toBe(404);
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.orderFlag.mockResolvedValue(false);
    expect((await request("POST", "/stock/flags/nope/ordered")).status).toBe(404);
  });

  it("passes the arrived amount on", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("POST", "/stock/flags/f1/arrived", { amount: 20 })).status).toBe(200);
    expect(state.store.arriveFlag).toHaveBeenCalledWith("f1", 20, { id: "harnold", name: "Harnold" });
  });

  it("copies the counts to the Master after a change, and not after a refusal", async () => {
    await request("PUT", "/stock/p1", { onHand: 3, lowAt: 1 });
    expect(state.syncStockSheet).not.toHaveBeenCalled();
    await request("POST", "/stock/use", { taskId: "j7", items: [{ productId: "p1", amount: 1, unit: "L" }] });
    state.requireMember.mockResolvedValue(HARNOLD);
    await request("PUT", "/stock/p1", { onHand: 3, lowAt: 1 });
    await request("POST", "/stock/flags/f1/arrived", { amount: 20 });
    expect(state.syncStockSheet).toHaveBeenCalledTimes(3);
  });
});
