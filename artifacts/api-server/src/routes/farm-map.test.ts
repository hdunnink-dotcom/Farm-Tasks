import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn(), rows: vi.fn(), save: vi.fn() }));
vi.mock("@workspace/db", () => ({
  farmMap: { id: "id" },
  db: {
    select: () => ({ from: () => ({ where: state.rows }) }),
    insert: () => ({ values: (values: unknown) => ({ onConflictDoUpdate: async () => state.save(values) }) }),
  },
}));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isHarnold: (member: { role: string }) => member.role === "master" }));

import router from "./farm-map";

async function request(method: string, path: string, body?: unknown) {
  const app = express();
  app.use((req, _res, next) => { req.log = { error: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const point = (name: string, lng = 170) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, -40] }, properties: { name } });
const updatedAt = new Date("2026-12-24T00:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  state.requireMember.mockResolvedValue({ role: "master" });
  state.rows.mockResolvedValue([{ layers: { gates: [point("G1")], tanks: [point("T1")] }, atlasLink: "https://example.com/map", updatedAt }]);
});

describe("map shapes", () => {
  it("go to members only", async () => {
    state.requireMember.mockResolvedValueOnce({ role: "worker" });
    expect(await request("GET", "/map/layers")).toMatchObject({ status: 200, cache: "private, no-cache", body: { layers: { gates: [point("G1")] }, updatedAt: updatedAt.toISOString() } });
    state.requireMember.mockImplementationOnce(async (_req: unknown, res: express.Response) => { res.status(401).json({ error: "Sign in" }); return null; });
    expect((await request("GET", "/map/layers")).status).toBe(401);
  });

  it("show what a file changes before saving it", async () => {
    const file = { layers: { gates: [point("G1"), point("G2"), { type: "Feature" }], unknown: [point("X")], tanks: [point("T1")] } };
    const expected = [
      { key: "tanks", label: "Tanks", before: 1, after: 1, changed: false, skipped: 0 },
      { key: "gates", label: "Gates", before: 1, after: 2, changed: true, skipped: 1 },
    ];
    expect((await request("POST", "/map/layers", file)).body).toEqual({ saved: false, layers: expected });
    expect(state.save).not.toHaveBeenCalled();
    expect((await request("POST", "/map/layers?dryRun=false", file)).body).toEqual({ saved: true, layers: expected });
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ layers: { gates: [point("G1"), point("G2")], tanks: [point("T1")] }, atlasLink: "https://example.com/map" }));
  });

  it("can change only the Atlas link, and only to a web address", async () => {
    await request("POST", "/map/layers?dryRun=false", { atlasLink: "https://example.com/new" });
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ atlasLink: "https://example.com/new", layers: { gates: [point("G1")], tanks: [point("T1")] } }));
    expect((await request("POST", "/map/layers?dryRun=false", { atlasLink: "javascript:alert(1)" })).status).toBe(400);
  });

  it("are changed by Harnold only", async () => {
    for (const role of ["worker", "manager"]) {
      state.requireMember.mockResolvedValueOnce({ role });
      expect((await request("POST", "/map/layers?dryRun=false", { layers: {} })).status).toBe(403);
    }
    expect(state.save).not.toHaveBeenCalled();
  });
});
