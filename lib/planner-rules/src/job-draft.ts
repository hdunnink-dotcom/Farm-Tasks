import { publicHoliday } from "./holidays";
import type { PlaceRecord } from "./places";
import { DAY_HOURS, DEFAULT_WORK_DAYS, dayLoads, dayOfWeek, moveWarnings, taskDays, type PlanTask } from "./plan-days";
import { currentCategory, suggestWork, workTypesFor, type WorkTypeLists } from "./work-types";

/** What was read out of one typed or spoken line, before the farm's own rules check it. */
export type RawJobDraft = {
  title: string;
  category: string;
  workType: string;
  placeIds: string[];
  /** Where, in words, when it is not one of the farm's places. */
  where: string;
  personIds: string[];
  /** Only days that were asked for. */
  dates: string[];
  daysNeeded: number;
  hoursPerDay: number | null;
  urgency: "Urgent" | "High" | "Medium" | "Low";
  recurrence: "none" | "weekly" | "biweekly" | "every4weeks" | "monthly" | "quarterly" | "yearly";
  steps: string[];
  notes: string;
  weatherNeed: "" | "dry" | "calm" | "evening";
  doBy: string;
  question: string;
};

export type DraftFarm = {
  today: string;
  categories: readonly string[];
  workTypes: WorkTypeLists;
  defaultCategory: string;
  places: Pick<PlaceRecord, "id" | "name" | "group" | "subgroup" | "latitude" | "longitude" | "hidden">[];
  people: { id: string; name: string; workDays: number[] }[];
  tasks: PlanTask[];
  rainyDays: string[];
  /** Days each person is away. */
  leave: Record<string, string[]>;
  /** Set for crew: the job is theirs, and Harnold checks it. */
  self?: string;
};

export type FilledJob = {
  task: string;
  group: string;
  workType: string;
  placeIds: string[];
  location: string;
  latitude: number | null;
  longitude: number | null;
  assigneeIds: string[];
  assigneeNames: string[];
  scheduledDates: string[];
  calendarStart: string;
  estimatedHours: number | null;
  urgency: RawJobDraft["urgency"];
  recurrence: RawJobDraft["recurrence"];
  steps: string[];
  notes: string;
  weatherNeed: RawJobDraft["weatherNeed"];
  doBy: string;
};

export type JobDraftResult = { draft: FilledJob; checks: string[]; question: string };

/** Rain at or above this many millimetres in a day counts as a wet day. */
export const RAIN_DAY_MM = 2;

const LOOK_AHEAD_DAYS = 28;
const shortDay = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const dayName = (date: string) => shortDay.format(new Date(`${date}T00:00:00Z`)).replace(",", "");

function addDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function isRealDay(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date;
}

const AMOUNT = /\b(\d+(?:[.,]\d+)?)\s*(ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|g|gm|grams?|kg|kgs|kilos?|kilograms?|ppm|%)(?![a-z])/gi;
const RATIO = /\b\d+(?:\.\d+)?\s*:\s*\d{2,}(?:\.\d+)?\b/g;

function amounts(text: string): string[] {
  const unit = (name: string) => name.startsWith("mill") ? "ml" : /^(kg|kilo)/.test(name) ? "kg" : name === "ml" || name === "ppm" || name === "%" ? name : name.startsWith("l") ? "l" : "g";
  return [
    ...[...text.matchAll(AMOUNT)].map((match) => `${Number(match[1]!.replace(",", "."))}${unit(match[2]!.toLowerCase())}`),
    // A time such as 7:30 is not a mixing ratio.
    ...(text.match(RATIO) ?? []).map((ratio) => ratio.replace(/\s/g, "")).filter((ratio) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(ratio)),
  ];
}

/** Takes out any sentence with an amount the person did not give: rates come from the label or Harnold, never from the bot. */
export function withoutNewRates(text: string, said: string): { text: string; removed: boolean } {
  const given = new Set(amounts(said));
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean);
  const kept = sentences.filter((sentence) => amounts(sentence).every((amount) => given.has(amount)));
  return kept.length === sentences.length ? { text: text.trim(), removed: false } : { text: kept.join(" "), removed: true };
}

/** The first days that suit everyone on the job: work days, not a holiday or leave, room left, and dry when it has to be. */
function freeDays(draft: FilledJob, count: number, farm: DraftFarm): string[] {
  const people = draft.assigneeIds.map((id) => farm.people.find((person) => person.id === id)!);
  const found: string[] = [];
  for (let step = draft.urgency === "Urgent" ? 0 : 1; step <= LOOK_AHEAD_DAYS && found.length < count; step++) {
    const date = addDays(farm.today, step);
    if (draft.doBy && date > draft.doBy) break;
    const dow = dayOfWeek(date);
    if (publicHoliday(date) || !(people.length ? people.every((person) => person.workDays.includes(dow)) : DEFAULT_WORK_DAYS.includes(dow))) continue;
    if ((draft.weatherNeed === "dry" || draft.weatherNeed === "calm") && farm.rainyDays.includes(date)) continue;
    if (people.some((person) => farm.leave[person.id]?.includes(date))) continue;
    const loads = dayLoads(date, farm.tasks);
    if (people.some((person) => (loads[person.id]?.hours ?? 0) + (draft.estimatedHours ?? 0) > DAY_HOURS)) continue;
    found.push(date);
  }
  return found.length === count ? found : [];
}

/** What to look at before the job goes on a day that was asked for. */
function dayChecks(draft: FilledJob, date: string, farm: DraftFarm): string[] {
  const names = Object.fromEntries(farm.people.map((person) => [person.id, person.name]));
  const planned: PlanTask = { id: "", source: "", scheduledDates: [], calendarStart: "", assigneeIds: draft.assigneeIds, estimatedHours: draft.estimatedHours, weatherNeed: draft.weatherNeed, doBy: draft.doBy };
  const found = moveWarnings(planned, date, {
    today: farm.today, tasks: farm.tasks, rainyDays: farm.rainyDays, names,
    workDaysFor: (id) => farm.people.find((person) => person.id === id)?.workDays ?? DEFAULT_WORK_DAYS,
  }).map((warning) => warning.text);
  const holiday = publicHoliday(date);
  if (holiday) found.push(holiday);
  for (const id of draft.assigneeIds) if (farm.leave[id]?.includes(date)) found.push(`${names[id]} is on leave`);
  return found;
}

/**
 * Turns what was read from the line into a job, using only the farm's own
 * categories, places and people. Finds a day when none was asked for, and lists
 * what to look at. Nothing is saved: the person checks the job first.
 */
export function finishJobDraft(raw: RawJobDraft, said: string, farm: DraftFarm, options: { asked?: boolean; findDay?: boolean } = {}): JobDraftResult {
  const checks: string[] = [];
  const places = [...new Set(raw.placeIds)].flatMap((id) => farm.places.find((place) => place.id === id && !place.hidden) ?? []).slice(0, 10);
  const location = places.length ? places.map((place) => place.name).join(", ") : raw.where.trim().slice(0, 200);
  const pin = places.find((place) => place.latitude !== null && place.longitude !== null);
  const people = farm.people.filter((person) => farm.self ? person.id === farm.self : raw.personIds.includes(person.id));

  const title = raw.title.trim().slice(0, 180) || said.trim().split("\n")[0]!.slice(0, 180);
  const picked = currentCategory(raw.category);
  const words = suggestWork({ title, location, category: farm.categories.includes(picked) ? picked : undefined }, farm);
  const group = words.category || farm.defaultCategory;
  const workType = workTypesFor(group, farm.workTypes).includes(raw.workType) ? raw.workType : words.workType;

  const notes = withoutNewRates(raw.notes, said);
  const steps = raw.steps.map((step) => withoutNewRates(step, said));
  const doBy = isRealDay(raw.doBy) && raw.doBy >= farm.today ? raw.doBy : "";
  const hours = raw.hoursPerDay && raw.hoursPerDay > 0 ? Math.min(DAY_HOURS, Math.max(0.25, Math.round(raw.hoursPerDay * 4) / 4)) : null;
  const draft: FilledJob = {
    task: title, group, workType,
    placeIds: places.map((place) => place.id), location, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
    assigneeIds: people.map((person) => person.id), assigneeNames: people.map((person) => person.name),
    scheduledDates: [], calendarStart: "", estimatedHours: hours, urgency: raw.urgency, recurrence: raw.recurrence,
    steps: steps.map((step) => step.text).filter(Boolean).slice(0, 20), notes: notes.text, weatherNeed: raw.weatherNeed, doBy,
  };

  const repeats = raw.recurrence !== "none";
  const real = [...new Set(raw.dates)].filter(isRealDay).sort();
  const asked = real.filter((date) => date >= farm.today).slice(0, repeats ? 1 : 14);
  if (real.length && !asked.length) checks.push("The day given is in the past, so a new one was picked.");
  if (asked.length) {
    draft.scheduledDates = asked;
    for (const date of asked) {
      const found = dayChecks(draft, date, farm);
      if (found.length) checks.push(`${dayName(date)}: ${found.join(", ")}.`);
    }
  } else if (options.findDay !== false) {
    const count = repeats ? 1 : Math.min(10, Math.max(1, Math.round(raw.daysNeeded) || 1));
    draft.scheduledDates = freeDays(draft, count, farm);
    checks.push(draft.scheduledDates.length
      ? `Day picked for you: ${draft.scheduledDates.map(dayName).join(", ")}.`
      : `No free day found ${doBy ? `up to ${dayName(doBy)}` : "in the next 4 weeks"}, so it has no day yet.`);
  }
  draft.calendarStart = draft.scheduledDates[0] ?? "";
  for (const date of draft.scheduledDates) {
    const fixed = farm.tasks.filter((task) => task.fixedDate && taskDays(task).includes(date)).flatMap((task) => task.task ?? []);
    if (fixed.length) checks.push(`Also on ${dayName(date)}: ${fixed.slice(0, 3).join(", ")}${fixed.length > 3 ? ` and ${fixed.length - 3} more` : ""}.`);
  }

  if (notes.removed || steps.some((step) => step.removed)) checks.push("An amount you did not give was left out. Take rates from the label or the job's mix.");
  if (workType === "Spraying") checks.push(farm.self ? "Harnold sets the mix for spray jobs." : "Set the mix for this spray job. The bot never fills in rates.");
  if (farm.self) checks.push("Harnold checks it before it goes on the plan.");
  return { draft, checks, question: options.asked ? "" : raw.question.trim().slice(0, 200) };
}
