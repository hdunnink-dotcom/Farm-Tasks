import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn() }));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember }));

import router from "./map-config";

async function get(): Promise<{ status: number; body: unknown; cache: string | null }> {
  const app = express();
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not expose a TCP port.");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/map/config`);
    return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

describe("map config", () => {
  const original = process.env.LINZ_BASEMAPS_API_KEY;
  beforeEach(() => {
    vi.clearAllMocks();
    state.requireMember.mockResolvedValue({ clerkId: "worker", role: "worker", status: "active" });
  });
  afterEach(() => {
    if (original === undefined) delete process.env.LINZ_BASEMAPS_API_KEY;
    else process.env.LINZ_BASEMAPS_API_KEY = original;
  });

  it("gives a signed-in member the LINZ key and keeps it out of shared caches", async () => {
    process.env.LINZ_BASEMAPS_API_KEY = "  test-key  ";
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ linzApiKey: "test-key" });
    expect(response.cache).toBe("private, no-store");
  });

  it("returns null when no key is set, so the map still works without aerial photos", async () => {
    delete process.env.LINZ_BASEMAPS_API_KEY;
    const response = await get();
    expect(response.body).toEqual({ linzApiKey: null });
  });

  it("gives nothing to someone who is not a farm member", async () => {
    process.env.LINZ_BASEMAPS_API_KEY = "test-key";
    state.requireMember.mockImplementation(async (_req: unknown, res: express.Response) => {
      res.status(401).json({ error: "Sign in required." });
      return null;
    });
    const response = await get();
    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain("test-key");
  });
});
