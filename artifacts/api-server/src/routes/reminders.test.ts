import express from "express";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ member: { clerkId: "kit", displayName: "Kit Smith", role: "worker" }, saveDevice: vi.fn(), pushTo: vi.fn(), removeDevice: vi.fn() }));
vi.mock("@workspace/db", () => ({
  farmMembers: {},
  db: { select: () => ({ from: () => ({ where: async () => [{ clerkId: "sam", displayName: "Sam" }, { clerkId: "kit", displayName: "Kit" }] }) }) },
}));
vi.mock("../lib/farm-access", () => ({ requireMember: async () => state.member, isMaster: (member: { role: string }) => member.role === "master" }));
vi.mock("../lib/push", () => ({
  pushPublicKey: async () => "key", deviceCounts: async () => new Map([["kit", 2]]), knownPushService: (url: string) => url.startsWith("https://fcm"),
  saveDevice: state.saveDevice, pushTo: state.pushTo, removeDevice: state.removeDevice,
}));

import router from "./reminders";

async function send(method: string, path: string, body?: unknown) {
  const app = express();
  app.use(express.json(), router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const one = app.listen(0, "127.0.0.1", () => resolve(one)); });
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  } finally { server.close(); }
}
const phone = { endpoint: "https://fcm/x", p256dh: "p", auth: "a" };

beforeEach(() => { vi.clearAllMocks(); state.member = { clerkId: "kit", displayName: "Kit Smith", role: "worker" }; state.pushTo.mockResolvedValue(1); });
afterEach(() => vi.unstubAllEnvs());

it("shows only a manager who has reminders on", async () => {
  expect((await send("GET", "/reminders")).body).toEqual({ publicKey: "key", people: [] });
  state.member = { clerkId: "sam", displayName: "Sam", role: "master" };
  expect((await send("GET", "/reminders")).body).toEqual({ publicKey: "key", people: [{ memberId: "kit", name: "Kit", devices: 2 }, { memberId: "sam", name: "Sam", devices: 0 }] });
});

it("saves my phone and shows it works the first time only", async () => {
  expect((await send("PUT", "/reminders/device", { ...phone, first: true })).body).toEqual({ sent: true });
  expect(state.saveDevice).toHaveBeenCalledWith("kit", expect.objectContaining(phone));
  expect(state.pushTo).toHaveBeenCalledWith("kit", expect.objectContaining({ title: "Reminders are on, Kit" }));
  expect((await send("PUT", "/reminders/device", phone)).body).toEqual({ sent: false });
  expect(state.pushTo).toHaveBeenCalledTimes(1);
  expect((await send("PUT", "/reminders/device", { ...phone, endpoint: "https://localhost/x" })).status).toBe(400);
  expect((await send("POST", "/reminders/device/remove", { endpoint: phone.endpoint })).status).toBe(204);
  expect(state.removeDevice).toHaveBeenCalledWith(phone.endpoint);
});

it("sends nothing from the practice copy", async () => {
  vi.stubEnv("PRACTICE_COPY", "true");
  expect((await send("GET", "/reminders")).body).toEqual({ publicKey: "", people: [] });
  expect((await send("PUT", "/reminders/device", { ...phone, first: true })).status).toBe(409);
  expect(state.saveDevice).not.toHaveBeenCalled();
});
