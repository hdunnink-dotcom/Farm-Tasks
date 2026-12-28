import { aucklandDate } from "@workspace/planner-rules";
import { LOCATION } from "./weather-forecast";

const RECENT_URL = "https://api.open-meteo.com/v1/forecast";
const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
/** The forecast service keeps about three months back; older days are in the archive. */
const RECENT_DAYS = 80;
const DAILY = "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max";
const known = new Map<string, string>();

export const clearDayWeather = () => known.clear();

type Daily = Partial<Record<"temperature_2m_max" | "temperature_2m_min" | "precipitation_sum" | "wind_speed_10m_max", Array<number | null>>>;
const tenth = (value: number) => String(Math.round(value * 10) / 10);

/** The weather on the farm on one day, as a line for the BioGro diary. Empty when it is not known. */
export async function dayWeather(date: string, options: { fetcher?: (url: string, init?: RequestInit) => Promise<Response>; today?: string } = {}): Promise<string> {
  const kept = known.get(date);
  if (kept) return kept;
  const today = options.today ?? aucklandDate(new Date());
  const daysAgo = (Date.parse(today) - Date.parse(date)) / 86_400_000;
  const url = `${daysAgo > RECENT_DAYS ? ARCHIVE_URL : RECENT_URL}?latitude=${LOCATION.latitude}&longitude=${LOCATION.longitude}&daily=${DAILY}&start_date=${date}&end_date=${date}&timezone=Pacific%2FAuckland`;
  const response = await (options.fetcher ?? fetch)(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`The weather service answered ${response.status}.`);
  const daily = ((await response.json()) as { daily?: Daily }).daily ?? {};
  const [max, min, rain, wind] = [daily.temperature_2m_max?.[0], daily.temperature_2m_min?.[0], daily.precipitation_sum?.[0], daily.wind_speed_10m_max?.[0]];
  if (typeof max !== "number" || typeof min !== "number" || typeof rain !== "number") return "";
  const text = `Max ${tenth(max)} C, min ${tenth(min)} C, rain ${tenth(rain)} mm${typeof wind === "number" ? `, wind up to ${Math.round(wind)} km/h` : ""} (Open-Meteo, whole day)`;
  // Today is not over yet, so its numbers can still change.
  if (date < today) known.set(date, text);
  return text;
}
