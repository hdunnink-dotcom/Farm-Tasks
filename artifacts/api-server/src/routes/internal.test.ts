import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sync: vi.fn(),
  outbox: vi.fn(),
  scan: vi.fn(),
  dailyPlan: vi.fn(),
  remind: vi.fn(),
  morning: vi.fn(),
}));

vi.mock("../lib/orchard-calendar", () => ({ syncOrchardCalendar: state.sync }));
vi.mock("../lib/task-outbox", () => ({ processTaskOutbox: state.outbox }));
vi.mock("../lib/claude-task-planner", () => ({ scanTaskSourcesIfDue: state.scan }));
vi.mock("../lib/work-days", () => ({ remindAboutHours: state.remind }));
vi.mock("../lib/morning", () => ({ sendMorning: state.morning }));
vi.mock("../lib/daily-plan", () => ({ runScheduledDailyPlanCheck: state.dailyPlan }));

import router from "./internal";

async function tick(): Promise<{ status: number; body: Record<string, unknown> }> {
  const app = express();
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not expose a TCP port.");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/internal/tick`, {
      method: "POST",
      headers: { "x-farm-cron-secret": "test-secret" },
    });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

describe("the scheduled tick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-secret";
    state.outbox.mockResolvedValue({});
    state.scan.mockResolvedValue({});
    state.dailyPlan.mockResolvedValue({});
  });

  it("leaves the calendar alone while the link is off", async () => {
    const response = await tick();

    expect(response.status).toBe(200);
    expect(state.sync).not.toHaveBeenCalled();
    expect(response.body.calendar).toEqual({ ok: true, result: "off" });
    expect(state.dailyPlan).toHaveBeenCalledOnce();
  });

  it("sends the morning and evening reminders, one failing without the other", async () => {
    state.morning.mockRejectedValue(new Error("down"));
    state.remind.mockResolvedValue({ sent: 1, failed: 0 });
    const { body } = await tick();
    expect(body.morning).toEqual({ ok: false, error: "down" });
    expect(body.hoursReminder).toEqual({ ok: true, result: { sent: 1, failed: 0 } });
  });

  it("does nothing in the practice copy", async () => {
    vi.stubEnv("PRACTICE_COPY", "true");
    expect((await tick()).body).toEqual({ practice: true });
    expect(state.outbox).not.toHaveBeenCalled();
    expect(state.morning).not.toHaveBeenCalled();
    expect(state.remind).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
