import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lookOnly, viewAsId } from "./view-as";

async function send(method: string, headers: Record<string, string> = {}) {
  const app = express();
  app.use(lookOnly);
  app.all("/tasks", (_req, res) => { res.json({ reached: true }); });
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/tasks`, { method, headers });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  } finally {
    server.close();
  }
}

afterEach(() => vi.unstubAllEnvs());

describe("seeing the app as somebody else", () => {
  it("reads who from the request, and nobody when it isn't there", () => {
    expect(viewAsId({ headers: { "x-farm-view-as": " lou " } } as never)).toBe("lou");
    expect(viewAsId({ headers: { "x-farm-view-as": "" } } as never)).toBeNull();
    expect(viewAsId({} as never)).toBeNull();
  });

  it("lets everything be read", async () => {
    expect(await send("GET", { "x-farm-view-as": "lou" })).toMatchObject({ status: 200, body: { reached: true } });
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("changes nothing in the real plan (%s)", async (method) => {
    const answer = await send(method, { "x-farm-view-as": "lou" });
    expect(answer).toMatchObject({ status: 403, body: { error: expect.stringMatching(/only looking/i) } });
    expect(answer.body.reached).toBeUndefined();
  });

  it("leaves everyone's own changes alone", async () => {
    expect((await send("POST")).status).toBe(200);
  });

  it("lets changes be tried in the practice copy", async () => {
    vi.stubEnv("PRACTICE_COPY", "true");
    expect((await send("POST", { "x-farm-view-as": "lou" })).status).toBe(200);
  });
});
