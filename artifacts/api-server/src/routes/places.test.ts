import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  isMaster: vi.fn(),
  listPlaces: vi.fn(),
  createPlace: vi.fn(),
  updatePlace: vi.fn(),
  applyPlaceImport: vi.fn(),
}));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster }));
vi.mock("../lib/places", () => ({
  listPlaces: state.listPlaces,
  createPlace: state.createPlace,
  updatePlace: state.updatePlace,
  applyPlaceImport: state.applyPlaceImport,
}));

import router from "./places";
import { jsonBodies } from "../lib/json-bodies";

async function request(method: "GET" | "POST" | "PATCH", path: string, body?: unknown) {
  const app = express();
  app.use(jsonBodies(["/places/import"]));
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

const WORKER = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };

function place(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    id, name, group: "Orchards", subgroup: "", geometry: null, latitude: null, longitude: null,
    hidden: false, hiddenReason: "", source: "atlas", atlasRef: id, ...extra,
  };
}

describe("places", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.requireMember.mockResolvedValue(WORKER);
    state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
    state.listPlaces.mockResolvedValue([place("a1", "Block A"), place("a2", "Old block", { hidden: true, hiddenReason: "harnold" })]);
    state.createPlace.mockImplementation(async (input: Record<string, unknown>) => ({ ...place("new", String(input.name)), ...input }));
    state.updatePlace.mockImplementation(async (id: string, changes: Record<string, unknown>) => (id === "a1" ? { ...place("a1", "Block A"), ...changes } : null));
    state.applyPlaceImport.mockResolvedValue({ linkedJobs: 3 });
  });

  it("gives members the places that are not hidden", async () => {
    const response = await request("GET", "/places?all=true");
    expect(response.status).toBe(200);
    expect(response.body.map((p: { name: string }) => p.name)).toEqual(["Block A"]);
  });

  it("leaves the shapes out of the list unless asked, so phones load it quickly", async () => {
    const shape = { type: "Polygon", coordinates: [[[1, 2], [3, 4], [5, 6], [1, 2]]] };
    state.listPlaces.mockResolvedValue([place("a1", "Block A", { geometry: shape, latitude: 3, longitude: 4 })]);
    const list = await request("GET", "/places");
    expect(list.body[0].geometry).toBeNull();
    expect(list.body[0].latitude).toBe(3);
    const withShapes = await request("GET", "/places?shapes=true");
    expect(withShapes.body[0].geometry).toEqual(shape);
  });

  it("gives Harnold hidden places too when he asks", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("GET", "/places?all=true");
    expect(response.body.map((p: { name: string }) => p.name)).toEqual(["Block A", "Old block"]);
  });

  it("lets only Harnold add, change or import places", async () => {
    for (const [method, path, body] of [
      ["POST", "/places", { name: "Shed", group: "Buildings and yards" }],
      ["PATCH", "/places/a1", { name: "x" }],
      ["POST", "/places/import", { places: [] }],
    ] as const) {
      const response = await request(method, path, body);
      expect(response.status).toBe(403);
      expect(response.body.error).toBe("Only Harnold can change places.");
    }
  });

  it("adds a hand-made place in a known folder", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("POST", "/places", { name: " Shed ", group: "swamp" });
    expect(response.status).toBe(201);
    expect(state.createPlace).toHaveBeenCalledWith(expect.objectContaining({ name: "Shed", group: "Other", source: "manual" }));
  });

  it("needs a name", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("POST", "/places", { name: "  ", group: "Other" });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("A place needs a name.");
  });

  it("hides a place by hand", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PATCH", "/places/a1", { hidden: true });
    expect(response.status).toBe(200);
    expect(state.updatePlace).toHaveBeenCalledWith("a1", { hidden: true, hiddenReason: "harnold" });
  });

  it("gives 404 for a missing place", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("PATCH", "/places/zz", { name: "x" });
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Place not found.");
  });

  it("does not read a big import until it knows the sender is Harnold", async () => {
    const big = { places: [{ atlasRef: "a1", name: "Block A", group: "Orchards", geometry: { note: "x".repeat(2_000_000) } }] };
    const refused = await request("POST", "/places/import", big);
    expect(refused.status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    const read = await request("POST", "/places/import", big);
    expect(read.status).toBe(200);
  });

  it("shows what an import would change without saving by default", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.listPlaces.mockResolvedValue([place("a1", "Block A"), place("a2", "Old name"), place("a3", "Gone")]);
    const response = await request("POST", "/places/import", {
      places: [
        { atlasRef: "a1", name: "Block A", group: "Orchards" },
        { atlasRef: "a2", name: "New name", group: "Orchards" },
        { atlasRef: "n1", name: "Fresh", group: "Paddocks" },
      ],
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      saved: false, added: ["Fresh"], renamed: ["Old name > New name"], restored: [], updated: [], hidden: ["Gone"], unchanged: ["Block A"], linkedJobs: 0,
    });
    expect(state.applyPlaceImport).not.toHaveBeenCalled();
  });

  it("saves an import when dryRun is false", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("POST", "/places/import?dryRun=false", { places: [{ atlasRef: "a1", name: "Block A", group: "Orchards" }] });
    expect(response.status).toBe(200);
    expect(response.body.saved).toBe(true);
    expect(response.body.linkedJobs).toBe(3);
    expect(state.applyPlaceImport).toHaveBeenCalledTimes(1);
  });

  it("needs an atlasRef on every imported place", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const response = await request("POST", "/places/import", { places: [{ name: "No ref", group: "Other" }] });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Each place from Atlas needs an atlasRef.");
  });
});
