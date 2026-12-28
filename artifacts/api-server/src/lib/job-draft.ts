import { gte } from "drizzle-orm";
import { z } from "zod";
import { anthropic, claudeModel } from "@workspace/integrations-anthropic-ai";
import { db, farmLeaveDays, farmMembers } from "@workspace/db";
import { aucklandDate, finishJobDraft, RAIN_DAY_MM, workTypesFor, type DraftFarm, type JobDraftResult, type RawJobDraft } from "@workspace/planner-rules";
import { getFarmSettings } from "./farm-settings";
import { listSheetTasks } from "./farm-sheet";
import { logger } from "./logger";
import { loadPastJobs } from "./past-hours";
import { listPlaces } from "./places";
import { getProducts } from "./spray-store";
import { taskAssignedTo } from "./task-access";
import { getCrewPlanWeather } from "./weather-forecast";

const URGENCY = ["Urgent", "High", "Medium", "Low"] as const;
const RECURRENCE = ["none", "weekly", "biweekly", "every4weeks", "monthly", "quarterly", "halfyearly", "yearly"] as const;
const WEATHER = ["", "dry", "calm", "evening"] as const;

const answerSchema = z.object({
  title: z.string(), category: z.string(), workType: z.string(), placeIds: z.array(z.string()), where: z.string(), people: z.array(z.string()),
  dates: z.array(z.string()), daysNeeded: z.number(), hoursPerDay: z.number().nullable(), urgency: z.enum(URGENCY), recurrence: z.enum(RECURRENCE),
  steps: z.array(z.string()), notes: z.string(), weatherNeed: z.enum(WEATHER), doBy: z.string(), question: z.string(),
});

const text = { type: "string" } as const;
const texts = { type: "array", items: text } as const;
const answerFormat = {
  type: "json_schema" as const,
  schema: {
    type: "object",
    properties: {
      title: text, category: text, workType: text, placeIds: texts, where: text, people: texts, dates: texts, daysNeeded: { type: "integer" },
      hoursPerDay: { type: ["number", "null"] }, urgency: { type: "string", enum: [...URGENCY] }, recurrence: { type: "string", enum: [...RECURRENCE] },
      steps: texts, notes: text, weatherNeed: { type: "string", enum: [...WEATHER] }, doBy: text, question: text,
    },
    required: Object.keys(answerSchema.shape),
    additionalProperties: false,
  },
};

const SYSTEM = `You turn one line from a farm worker or manager into a job for the farm planner. The farm is a certified organic orchard, pasture and native planting farm in New Zealand. The person checks the job before it is saved.

Fields:
- title: short, starts with the action, in the person's own words. No day, name or hours in it.
- category and workType: from the lists given, spelled exactly the same. Empty when none fits.
- placeIds: ids from the places list that the line names. Never guess one. where: the place in words when it is not in the list, else empty.
- people: keys from the people list, only when the line names them.
- dates: only days the line asks for, as YYYY-MM-DD, using the calendar given. Leave empty when no day is asked for; the planner finds one.
- daysNeeded: how many days the job takes, usually 1. hoursPerDay: hours per person per day, up to 8. Use the hours in the line, else a fair estimate, or null when you can't tell.
- urgency: Medium unless the line says otherwise. recurrence: only when the line says it repeats.
- steps: up to 6 short steps, only when they help someone do the job. Empty for a simple job.
- notes: only facts from the line that fit nowhere else.
- weatherNeed: dry for work that needs a dry day, calm for spraying, evening for biology sprays, else empty.
- doBy: the last day it may be done, only when the line gives one.
- question: one short question, only when the job can't be done without the answer, such as which gully. Else empty.

Never give rates, amounts, mixes or product names that are not in the line. Write plain New Zealand English, without dashes or underscores.`;

const weekday = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "short" });

function calendar(today: string): string {
  return Array.from({ length: 28 }, (_, index) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return `${weekday.format(date)} ${date.toISOString().slice(0, 10)}${index === 0 ? " (today)" : ""}`;
  }).join(", ");
}

export type EarlierQuestion = { question: string; answer: string };

async function askClaude(said: string, farm: DraftFarm, earlier?: EarlierQuestion): Promise<RawJobDraft> {
  const lists = [
    `Categories and types of work:\n${farm.categories.map((name) => `${name}: ${workTypesFor(name, farm.workTypes).join(", ")}`).join("\n")}`,
    `Places (id = name, folder):\n${farm.places.filter((place) => !place.hidden).map((place) => `${place.id} = ${place.name}, ${[place.group, place.subgroup].filter(Boolean).join(" ")}`).join("\n")}`,
    farm.self ? "" : `People:\n${farm.people.map((person, index) => `p${index + 1} = ${person.name}`).join("\n")}`,
    `Calendar: ${calendar(farm.today)}`,
  ].filter(Boolean).join("\n\n");
  const response = await anthropic.messages.create({
    model: claudeModel(),
    max_tokens: 8000,
    system: SYSTEM,
    output_config: { effort: "low", format: answerFormat },
    messages: [{ role: "user", content: `${lists}\n\nThe line:\n${said}${earlier ? `\n\nYou asked: ${earlier.question}\nAnswer: ${earlier.answer || "No answer, carry on without it."}` : ""}` }],
  }, { timeout: 20_000, maxRetries: 0 });
  if (response.stop_reason !== "end_turn") throw new Error(`No usable answer: ${response.stop_reason}`);
  const { people, ...rest } = answerSchema.parse(JSON.parse(response.content.flatMap((block) => block.type === "text" ? [block.text] : []).at(-1) ?? ""));
  return { ...rest, personIds: people.flatMap((key) => farm.people[Number(/^p(\d+)$/.exec(key)?.[1]) - 1]?.id ?? []) };
}

/** Without Claude: the line is the title, and the words give the category, type and place. */
function fromWords(said: string, farm: DraftFarm): RawJobDraft {
  const words = ` ${said.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const named = farm.places.filter((place) => !place.hidden && words.includes(` ${place.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `));
  return {
    title: "", category: "", workType: "", placeIds: named.map((place) => place.id), where: "", personIds: [], dates: [], daysNeeded: 1, hoursPerDay: null,
    urgency: "Medium", recurrence: "none", steps: [], notes: "", weatherNeed: "", doBy: "", question: "",
  };
}

/** Fills in a whole job from one typed or spoken line. Nothing is saved. */
export async function draftJob(said: string, farm: DraftFarm, earlier?: EarlierQuestion): Promise<JobDraftResult & { filledBy: "claude" | "words" }> {
  const words = earlier?.answer ? `${said}\n${earlier.answer}` : said;
  try {
    return { ...finishJobDraft(await askClaude(said, farm, earlier), words, farm, { asked: Boolean(earlier) }), filledBy: "claude" };
  } catch (err) {
    logger.warn({ err }, "Claude could not fill in the job; using its words only");
    // The words may name a day this can't read, so it is left for the person to pick.
    const result = finishJobDraft(fromWords(said, farm), said, farm, { findDay: false });
    const why = err instanceof Error && /credit balance is too low/i.test(err.message) ? "The bot's Claude account is out of credit" : "The bot could not be reached";
    return { ...result, checks: [`${why}, so only the title, place and type of work are filled in. Pick a day.`, ...result.checks], filledBy: "words" };
  }
}

/** What the rules need to know about the farm. Crew only get their own jobs in it; only Harnold reads who is on leave. */
export async function draftFarm(self?: string, privateLeave = false, now = new Date()): Promise<DraftFarm> {
  const today = aucklandDate(now);
  const [settings, places, members, tasks, leave, products, forecast] = await Promise.all([
    getFarmSettings(), listPlaces(), db.select().from(farmMembers), listSheetTasks(),
    db.select({ memberId: farmLeaveDays.memberId, date: farmLeaveDays.workDate }).from(farmLeaveDays).where(gte(farmLeaveDays.workDate, today)),
    getProducts(),
    // The job can still be filled in without the forecast.
    getCrewPlanWeather({}).catch(() => null),
  ]);
  // The job can still be filled in without earlier hours.
  const past = await loadPastJobs(tasks, self).catch(() => []);
  const away: Record<string, string[]> = {};
  for (const day of leave) (away[day.memberId] ??= []).push(day.date);
  return {
    today, categories: settings.groups, workTypes: settings.workTypes, defaultCategory: settings.defaultGroup, places,
    people: members.filter((member) => self ? member.clerkId === self : member.status === "active" || member.status === "invited")
      .map((member) => ({ id: member.clerkId, name: member.displayName, workDays: member.workDays })),
    tasks: tasks.filter((task) => !task.done && !task.skippedReason && (!self || taskAssignedTo(task, self)))
      .map((task) => ({ ...task, scheduledDates: task.scheduledDates ?? [], assigneeIds: task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : [] })),
    rainyDays: (forecast?.days ?? []).filter((day) => day.totalRainMm >= RAIN_DAY_MM).map((day) => day.date),
    leave: away, privateLeave, past, products: products.map((product) => product.name), ...(self ? { self } : {}),
  };
}
