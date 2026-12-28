import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDayWeather, dayWeather } from "./day-weather";

const answer = (daily: unknown) => vi.fn(async (_url: string) => new Response(JSON.stringify({ daily }), { status: 200 }));
const DAY = { temperature_2m_max: [21.36], temperature_2m_min: [8.9], precipitation_sum: [0], wind_speed_10m_max: [14.2] };

describe("dayWeather", () => {
  beforeEach(clearDayWeather);

  it("gives one line for the diary and says where it is from", async () => {
    const fetcher = answer(DAY);
    expect(await dayWeather("2026-12-18", { fetcher, today: "2026-12-28" })).toBe("Max 21.4 C, min 8.9 C, rain 0 mm, wind up to 14 km/h (Open-Meteo, whole day)");
    expect(String(fetcher.mock.calls[0][0])).toContain("start_date=2026-12-18&end_date=2026-12-18");
  });

  it("asks once for a day that is over, and again for today", async () => {
    const fetcher = answer(DAY);
    await dayWeather("2026-12-18", { fetcher, today: "2026-12-28" });
    await dayWeather("2026-12-18", { fetcher, today: "2026-12-28" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await dayWeather("2026-12-28", { fetcher, today: "2026-12-28" });
    await dayWeather("2026-12-28", { fetcher, today: "2026-12-28" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("is empty when the numbers are missing", async () => {
    expect(await dayWeather("2026-12-18", { fetcher: answer({ temperature_2m_max: [null], temperature_2m_min: [null], precipitation_sum: [null] }), today: "2026-12-28" })).toBe("");
  });

  it("goes to the archive for a day long ago", async () => {
    const fetcher = answer(DAY);
    await dayWeather("2026-08-01", { fetcher, today: "2026-12-28" });
    expect(String(fetcher.mock.calls[0][0])).toContain("archive-api.open-meteo.com");
  });
});
