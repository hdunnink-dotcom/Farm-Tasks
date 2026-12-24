import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ requireMember: vi.fn(), isMaster: vi.fn(), getCrewPlanWeather: vi.fn() }));
vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster }));
vi.mock("../lib/weather-forecast", () => ({ getCrewPlanWeather: state.getCrewPlanWeather, WeatherForecastError: class extends Error {} }));

import router from "./weather";

async function get(path: string) {
  const app = express();
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const listening = app.listen(0, "127.0.0.1", () => resolve(listening)); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("GET /weather/crew-plan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.getCrewPlanWeather.mockResolvedValue({ days: [] });
  });

  it("gives the crew the forecast, but only the saved one", async () => {
    state.requireMember.mockResolvedValue({ clerkId: "kit", role: "worker" });
    state.isMaster.mockReturnValue(false);
    expect(await get("/weather/crew-plan?refresh=1&provider=metocean")).toEqual({ status: 200, body: { days: [] } });
    expect(state.getCrewPlanWeather).toHaveBeenCalledWith({ force: false, provider: undefined });
  });

  it("lets a manager ask for a fresh forecast", async () => {
    state.requireMember.mockResolvedValue({ clerkId: "olive", role: "master" });
    state.isMaster.mockReturnValue(true);
    await get("/weather/crew-plan?refresh=1");
    expect(state.getCrewPlanWeather).toHaveBeenCalledWith({ force: true, provider: undefined });
  });
});
