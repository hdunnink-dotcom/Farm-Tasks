import { normalizeConfiguredTaskCategory } from "./task-categories";
import type { TaskRecurrence } from "./farm-sheet";
import { TASK_WEATHER_NEEDS, type TaskWeatherNeed } from "./task-weather";
import { normalizeMix, type MixLine } from "./spray-records";

type LocationTimestampInput = {
  locationCapturedAt?: string | null;
  group?: string;
  workType?: string;
  calendarStart?: string;
  scheduledDates?: string[];
  recurrence?: TaskRecurrence;
  repeatWeekly?: boolean;
  doBy?: string;
  estimatedHours?: number | null;
  weatherNeed?: TaskWeatherNeed;
  placeIds?: string[];
  mix?: MixLine[];
  mixId?: string;
};

/** Places on a job: trimmed, no repeats, in the order picked. */
function normalizePlaceIds(value: string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const ids = [...new Set(value.map((id) => id.trim()).filter(Boolean))];
  if (ids.length > 10) throw new Error("A job can have at most 10 places.");
  return ids;
}

/** Hours per person per day, to the nearest quarter hour. */
export function normalizeEstimatedHours(value: number | null | undefined): number | null | undefined {
  if (value === undefined || value === null) return value;
  const rounded = Math.round(value * 4) / 4;
  if (!Number.isFinite(rounded) || rounded < 0.25 || rounded > 24) throw new Error("Hours must be between 0.25 and 24.");
  return rounded;
}

/** The last day a job may be done on, or empty for no deadline. */
export function normalizeDoBy(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed && !(/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && validDatePart(trimmed))) throw new Error("Do-by must be a date.");
  return trimmed;
}

function normalizeWeatherNeed(value: string | undefined): TaskWeatherNeed | undefined {
  if (value === undefined) return undefined;
  if (!(TASK_WEATHER_NEEDS as readonly string[]).includes(value)) throw new Error("Weather need must be dry, calm, evening or none.");
  return value as TaskWeatherNeed;
}

function validDatePart(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

/** Empty is an intentional unschedule; date-only values are all-day tasks and timestamps identify an instant. */
export function normalizeCalendarStart(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim();
  if (normalized === "") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    if (validDatePart(normalized)) return normalized;
    throw new Error("Calendar start must be a valid ISO date or an instant with a Z or UTC offset.");
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) || !validDatePart(normalized)) {
    throw new Error("Calendar start must be a valid ISO date or an instant with a Z or UTC offset.");
  }
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) throw new Error("Calendar start must be a valid ISO date or an instant with a Z or UTC offset.");
  return date.toISOString();
}

export const MAX_SCHEDULED_DATES = 366;

/** Validates canonical Auckland date keys and makes one deterministic schedule. */
export function normalizeScheduledDates(value: string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  if (value.length > MAX_SCHEDULED_DATES) {
    throw new Error(`A task can be scheduled on at most ${MAX_SCHEDULED_DATES} dates.`);
  }
  const dates = value.map((date) => date.trim());
  if (dates.some((date) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || !validDatePart(date))) {
    throw new Error("Scheduled dates must be valid Auckland YYYY-MM-DD date keys.");
  }
  return [...new Set(dates)].sort();
}

function aucklandDateKey(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Sheet rows use an empty string for a deliberately cleared timestamp.
 * An omitted property must stay omitted so partial task updates preserve
 * the existing GPS capture metadata.
 */
export function normalizeSheetTaskInput<T extends object>(
  input: T & LocationTimestampInput,
): Omit<T, "locationCapturedAt"> & { locationCapturedAt?: string } {
  const { locationCapturedAt, calendarStart, scheduledDates, recurrence, repeatWeekly, doBy, estimatedHours, weatherNeed, placeIds, mix, mixId, workType, ...rest } = input;
  const canonicalMix = normalizeMix(mix);
  const canonicalPlaces = normalizePlaceIds(placeIds);
  const canonicalDoBy = normalizeDoBy(doBy);
  const canonicalHours = normalizeEstimatedHours(estimatedHours);
  const canonicalWeather = normalizeWeatherNeed(weatherNeed);
  const normalized = "group" in rest
    ? { ...rest, group: normalizeConfiguredTaskCategory(rest.group) }
    : rest;
  const withLocation = locationCapturedAt === undefined
    ? normalized
    : { ...normalized, locationCapturedAt: locationCapturedAt ?? "" };
  const canonicalStart = normalizeCalendarStart(calendarStart);
  const canonicalSchedule = normalizeScheduledDates(scheduledDates);
  const canonicalRecurrence = recurrence ?? (
    repeatWeekly === true ? "weekly" : undefined
  );
  // Only judge the schedule when this input actually sets one. A partial edit
  // that carries the recurrence but not the dates (e.g. marking done or
  // reassigning) keeps the task's saved start; the route checks that.
  const setsSchedule = calendarStart !== undefined || scheduledDates !== undefined;
  if (setsSchedule && canonicalRecurrence && canonicalRecurrence !== "none" && !(canonicalSchedule?.[0] ?? canonicalStart)) {
    throw new Error(canonicalRecurrence === "weekly"
      ? "Weekly tasks require a scheduled calendar start."
      : "Recurring tasks require a scheduled calendar start.");
  }
  return {
    ...withLocation,
    ...(canonicalDoBy === undefined ? {} : { doBy: canonicalDoBy }),
    ...(canonicalHours === undefined ? {} : { estimatedHours: canonicalHours }),
    ...(canonicalWeather === undefined ? {} : { weatherNeed: canonicalWeather }),
    ...(canonicalPlaces === undefined ? {} : { placeIds: canonicalPlaces }),
    ...(canonicalMix === undefined ? {} : { mix: canonicalMix }),
    ...(mixId === undefined ? {} : { mixId: mixId.trim() }),
    ...(workType === undefined ? {} : { workType: workType.trim() }),
    ...(canonicalSchedule === undefined
      ? (canonicalStart === undefined ? {} : { calendarStart: canonicalStart })
      : {
        scheduledDates: canonicalSchedule,
        // Keep a primary task's valid instant (and therefore its time of day)
        // while that Auckland day remains selected. Date-only and stale
        // anchors continue to use the earliest selected linked day.
        calendarStart: canonicalStart?.includes("T")
          && canonicalSchedule.includes(aucklandDateKey(canonicalStart))
          ? canonicalStart
          : canonicalSchedule[0] ?? "",
      }),
    ...(canonicalRecurrence === undefined ? (repeatWeekly === undefined ? {} : { repeatWeekly }) : {
      recurrence: canonicalRecurrence,
      repeatWeekly: canonicalRecurrence === "weekly",
    }),
  } as Omit<T, "locationCapturedAt"> & { locationCapturedAt?: string };
}