import { publicHoliday } from "./holidays";
import { hoursInWords, pastHours, type PastJob } from "./past-hours";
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
  recurrence: "none" | "weekly" | "biweekly" | "every4weeks" | "monthly" | "quarterly" | "halfyearly" | "yearly";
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
  /** Say only that someone isn't available, for managers who don't see leave. */
  privateLeave?: boolean;
  /** Names on the spray and stock list. One the person didn't say is left out. */
  products?: string[];
  /** Finished jobs with the hours written down for them. */
  past?: PastJob[];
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

const NUMBER_WORDS: Record<string, string> = {
  half: "0.5", a: "1", an: "1", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", fifteen: "15", twenty: "20", thirty: "30", forty: "40", fifty: "50", hundred: "100",
};
const UNITS: Array<[name: string, words: string]> = [
  ["ml", "ml|millilit(?:re|er)s?"], ["kg", "kgs?|kilos?|kilograms?"], ["l", "l|lit(?:re|er)s?"], ["g", "g|gms?|grams?"], ["ppm", "ppm"], ["%", "%|per ?cent"],
  ["t", "t|tonnes?|tons?"], ["cup", "cups?|cupfuls?"], ["tsp", "tsps?|teaspoons?"], ["tbsp", "tbsps?|tablespoons?"], ["spoon", "spoons?|spoonfuls?"],
  ["bag", "bags?"], ["bucket", "buckets?|bucketfuls?"], ["handful", "handfuls?"], ["scoop", "scoops?"], ["drop", "drops?"],
];
const NUMBER = `(?:\\d+(?:[.,]\\d+)?|\\b(?:${Object.keys(NUMBER_WORDS).join("|")})\\b)`;
/** "300 g", "200 to 300 g", "two cups of", "half a litre". */
const AMOUNT = new RegExp(`(?:(${NUMBER})\\s*(?:-|to|or)\\s*)?(${NUMBER})\\s*(?:an?\\s+)?(?:${UNITS.map(([, words]) => `(${words})`).join("|")})(?![a-z])`, "gi");
const RATIO = /\b\d+(?:\.\d+)?\s*:\s*\d{2,}(?:\.\d+)?\b/g;

function amounts(text: string): string[] {
  const number = (word: string) => Number((NUMBER_WORDS[word.toLowerCase()] ?? word).replace(",", "."));
  return [
    ...[...text.matchAll(AMOUNT)].flatMap((match) => {
      const [whole, from, value, ...units] = match;
      // "Take a bucket" is a tool; "a bucket of lime" is an amount.
      if (/^an?$/i.test(value!) && !/^ of /i.test(text.slice(match.index + whole.length))) return [];
      const unit = UNITS[units.findIndex((found) => typeof found === "string" && found)]![0];
      return [from, value].flatMap((word) => word ? [`${number(word)}${unit}`] : []);
    }),
    // A time such as 7:30 is not a mixing ratio.
    ...(text.match(RATIO) ?? []).map((ratio) => ratio.replace(/\s/g, "")).filter((ratio) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(ratio)),
  ];
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** The farm's products named in a text, by the whole name or by a first word that says enough ("Nordox"). */
function namedProducts(text: string, products: string[]): string[] {
  const words = plain(text);
  return products.filter((name) => {
    const whole = plain(name);
    const first = whole.trim().split(" ")[0]!;
    return whole.trim() && (words.includes(whole) || (first.length >= 6 && words.includes(` ${first} `)));
  });
}

/** Takes out any sentence with an amount or product the person did not give: rates come from the label or Harnold, never from the bot. */
export function withoutNewRates(text: string, said: string, products: string[] = []): { text: string; removed: boolean } {
  const given = new Set([...amounts(said), ...namedProducts(said, products)]);
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean);
  const kept = sentences.filter((sentence) => [...amounts(sentence), ...namedProducts(sentence, products)].every((item) => given.has(item)));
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

const PAST_TIMES = 5;
const span = (hours: number[]) => { const low = Math.min(...hours), high = Math.max(...hours); return low === high ? `${low} h` : `${low} to ${high} h`; };

/** How long the job takes by the hours written down for earlier ones. A time the person gave always wins. */
function fromPastHours(draft: FilledJob, daysNeeded: number, said: string, farm: DraftFarm): { hours: number | null; days: number; check: string } {
  const kept = { hours: draft.estimatedHours, days: daysNeeded, check: "" };
  if (hoursInWords(said)) return kept;
  const { same, similar } = pastHours({ title: draft.task, group: draft.group, workType: draft.workType }, farm.past ?? []);
  const used = (same.length ? same : similar).slice(0, PAST_TIMES);
  if (!used.length) return kept;
  const totals = used.map((job) => job.hours);
  const people = Math.max(1, draft.assigneeIds.length);
  const each = [...totals].sort((a, b) => a - b)[Math.floor(totals.length / 2)]! / people;
  const days = Math.min(10, Math.ceil(each / DAY_HOURS));
  const hours = Math.min(DAY_HOURS, Math.ceil(each / days * 4) / 4);
  if (!same.length) {
    const check = `No hours yet for this job. Similar jobs took ${span(totals)} in total.`;
    return draft.estimatedHours === null ? { hours, days, check } : { ...kept, check };
  }
  const when = used.length > 1 ? `the last ${used.length} times` : `on ${dayName(used[0]!.date)}`;
  const share = `${hours} h${people > 1 ? " a person" : ""}${days > 1 ? ` a day for ${days} days` : ""}`;
  return { hours, days, check: `This job took ${span(totals)} in total ${when}, so ${share} is filled in.` };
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
  for (const id of draft.assigneeIds) if (farm.leave[id]?.includes(date)) found.push(farm.privateLeave ? `${names[id]} isn't available` : `${names[id]} is on leave`);
  return found;
}

/**
 * Turns what was read from the line into a job, using only the farm's own
 * categories, places and people. Finds a day when none was asked for, and lists
 * what to look at. Nothing is saved: the person checks the job first.
 */
export function finishJobDraft(raw: RawJobDraft, said: string, farm: DraftFarm, options: { asked?: boolean; findDay?: boolean } = {}): JobDraftResult {
  const checks: string[] = [];
  let leftOut = false;
  const clean = (text: string) => {
    const result = withoutNewRates(text, said, farm.products);
    leftOut ||= result.removed;
    return result;
  };
  const places = [...new Set(raw.placeIds)].flatMap((id) => farm.places.find((place) => place.id === id && !place.hidden) ?? []).slice(0, 10);
  const location = places.length ? places.map((place) => place.name).join(", ") : clean(raw.where).text.slice(0, 200);
  const pin = places.find((place) => place.latitude !== null && place.longitude !== null);
  const people = farm.people.filter((person) => farm.self ? person.id === farm.self : raw.personIds.includes(person.id));

  const asTitle = clean(raw.title);
  const title = (asTitle.removed ? "" : asTitle.text.slice(0, 180)) || said.trim().split("\n")[0]!.slice(0, 180);
  const picked = currentCategory(raw.category);
  const words = suggestWork({ title, location, category: farm.categories.includes(picked) ? picked : undefined }, farm);
  const group = words.category || farm.defaultCategory;
  const workType = workTypesFor(group, farm.workTypes).includes(raw.workType) ? raw.workType : words.workType;

  const notes = clean(raw.notes).text;
  const steps = raw.steps.map((step) => clean(step).text).filter(Boolean);
  const question = options.asked ? { text: "", removed: false } : clean(raw.question);
  const doBy = isRealDay(raw.doBy) && raw.doBy >= farm.today ? raw.doBy : "";
  const hours = raw.hoursPerDay && raw.hoursPerDay > 0 ? Math.min(DAY_HOURS, Math.max(0.25, Math.round(raw.hoursPerDay * 4) / 4)) : null;
  const draft: FilledJob = {
    task: title, group, workType,
    placeIds: places.map((place) => place.id), location, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
    assigneeIds: people.map((person) => person.id), assigneeNames: people.map((person) => person.name),
    scheduledDates: [], calendarStart: "", estimatedHours: hours, urgency: raw.urgency, recurrence: raw.recurrence,
    steps: steps.slice(0, 20), notes, weatherNeed: raw.weatherNeed, doBy,
  };

  const past = fromPastHours(draft, Math.min(10, Math.max(1, Math.round(raw.daysNeeded) || 1)), said, farm);
  draft.estimatedHours = past.hours;
  if (past.check) checks.push(past.check);

  const repeats = raw.recurrence !== "none";
  const real = [...new Set(raw.dates)].filter(isRealDay).sort();
  const asked = real.filter((date) => date >= farm.today).slice(0, repeats ? 1 : 14);
  if (real.length && !asked.length) checks.push("The day given is in the past, so a new one was picked.");
  if (asked.length) {
    draft.scheduledDates = asked;
    if (past.check && !repeats && past.days > asked.length) checks.push(`It needs about ${past.days} days.`);
    for (const date of asked) {
      const found = dayChecks(draft, date, farm);
      if (found.length) checks.push(`${dayName(date)}: ${found.join(", ")}.`);
    }
  } else if (options.findDay !== false) {
    const count = repeats ? 1 : past.days;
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

  if (leftOut) checks.push("An amount or product you did not give was left out. Take rates from the label or the job's mix.");
  if (workType === "Spraying") checks.push(farm.self ? "Harnold sets the mix for spray jobs." : "Set the mix for this spray job. The bot never fills in rates.");
  if (farm.self) checks.push("Harnold checks it before it goes on the plan.");
  return { draft, checks, question: question.removed ? "" : question.text.slice(0, 200) };
}
