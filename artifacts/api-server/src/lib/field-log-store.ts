import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, farmFieldNews, farmPlaces, farmPlantMarks, farmSettings, farmTaskCompletionEvents, farmTasks, farmTrapChecks, farmTraps, farmWorkEntries } from "@workspace/db";
import { aucklandDate, checkJobId, FIRST_ROUND, isCheckNeed, type PlantMark } from "@workspace/planner-rules";

type By = { id: string; name: string };
export type PlantMarkInput = Pick<PlantMark, "placeId" | "kind" | "day" | "note" | "taskId" | "counts">;
export type TrapInput = { name: string; kind: string; latitude: number; longitude: number; everyDays: number; note: string; setDay: string };
export type TrapCheckInput = { day: string; caught: string; count: number; newBait: boolean; note: string };

/** Finished hand release jobs, and open ones with hours on them. A job with its own tick on the map counts through that tick. */
async function marksFromJobs(ticked: Set<string>): Promise<PlantMark[]> {
  const rows = await db.select({ id: farmTasks.id, done: farmTasks.done, placeIds: farmTasks.placeIds, updatedAt: farmTasks.updatedAt }).from(farmTasks)
    .where(and(eq(farmTasks.workType, "Hand release"), eq(farmTasks.skippedReason, ""), sql`jsonb_array_length(${farmTasks.placeIds}) > 0`));
  const jobs = rows.filter(({ id }) => !ticked.has(id));
  if (!jobs.length) return [];
  const ids = jobs.map(({ id }) => id);
  const [events, entries] = await Promise.all([
    db.select().from(farmTaskCompletionEvents).where(and(inArray(farmTaskCompletionEvents.taskId, ids), eq(farmTaskCompletionEvents.outcome, "done"))).orderBy(desc(farmTaskCompletionEvents.completedAt)),
    db.select({ taskId: farmWorkEntries.taskId, day: sql<string>`max(${farmWorkEntries.workDate})` }).from(farmWorkEntries).where(inArray(farmWorkEntries.taskId, ids)).groupBy(farmWorkEntries.taskId),
  ]);
  return jobs.flatMap((job): PlantMark[] => {
    const worked = entries.find(({ taskId }) => taskId === job.id)?.day;
    if (!job.done && !worked) return [];
    const event = job.done ? events.find(({ taskId }) => taskId === job.id) : undefined;
    const at = event?.completedAt ?? job.updatedAt;
    return job.placeIds.map((placeId) => ({
      id: `job:${job.id}:${placeId}`, placeId, kind: job.done ? "released" : "part", day: worked ?? aucklandDate(at), note: "", byId: "", byName: event?.completedByName ?? "",
      taskId: job.id, fromJob: true, at: at.toISOString(),
    }));
  });
}

/** Whether the job a check asked for is made and finished. The crew can't see jobs that are not theirs, so the check says it. */
async function withCheckJobs(ticks: PlantMark[]): Promise<PlantMark[]> {
  const ids = ticks.filter(({ kind }) => isCheckNeed(kind)).map(({ id }) => checkJobId(id));
  const jobs = ids.length ? await db.select({ id: farmTasks.id, done: farmTasks.done }).from(farmTasks).where(inArray(farmTasks.id, ids)) : [];
  return ticks.map((tick) => {
    if (!isCheckNeed(tick.kind)) return tick;
    const job = jobs.find(({ id }) => id === checkJobId(tick.id));
    return { ...tick, taskId: job?.id ?? "", taskDone: job?.done ?? false };
  });
}

export async function readPlantings(): Promise<{ releaseFrom: string; marks: PlantMark[] }> {
  const [rows, [settings]] = await Promise.all([
    db.select().from(farmPlantMarks), db.select({ from: farmSettings.releaseFrom }).from(farmSettings).where(eq(farmSettings.id, 1)),
  ]);
  const ticks = rows.map((row): PlantMark => ({
    id: row.id, placeId: row.placeId, kind: row.kind as PlantMark["kind"], day: row.day, note: row.note, byId: row.byId, byName: row.byName, taskId: row.taskId, counts: row.counts, fromJob: false, at: row.createdAt.toISOString(),
  }));
  const [fromJobs, checked] = await Promise.all([marksFromJobs(new Set(ticks.map(({ taskId }) => taskId).filter(Boolean))), withCheckJobs(ticks)]);
  const marks = [...checked, ...fromJobs];
  return { releaseFrom: settings?.from ?? FIRST_ROUND, marks: marks.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id)) };
}

/** Sending the same id again changes nothing. */
export async function addPlantMark(id: string, input: PlantMarkInput, by: By): Promise<void> {
  await db.insert(farmPlantMarks).values({ id, ...input, byId: by.id, byName: by.name }).onConflictDoNothing();
}

export async function findPlantMark(id: string) {
  const [mark] = await db.select().from(farmPlantMarks).where(eq(farmPlantMarks.id, id));
  return mark ?? null;
}

export async function removePlantMark(id: string): Promise<void> {
  await db.delete(farmPlantMarks).where(eq(farmPlantMarks.id, id));
}

export async function setReleaseFrom(releaseFrom: string): Promise<void> {
  await db.insert(farmSettings).values({ id: 1, releaseFrom }).onConflictDoUpdate({ target: farmSettings.id, set: { releaseFrom } });
}

export async function readTraps() {
  const [traps, checks] = await Promise.all([
    db.select().from(farmTraps).orderBy(farmTraps.createdAt),
    db.select().from(farmTrapChecks).orderBy(desc(farmTrapChecks.day), desc(farmTrapChecks.createdAt)),
  ]);
  return traps.map(({ removedAt, createdAt: _createdAt, updatedAt: _updatedAt, ...trap }) => ({
    ...trap, removed: removedAt !== null,
    checks: checks.filter(({ trapId }) => trapId === trap.id).map(({ trapId: _trapId, createdAt: _at, ...check }) => check),
  }));
}

/** Sets a trap, or changes it. The day it was set, and who set it, stay. */
export async function saveTrap(id: string, input: TrapInput, by: By): Promise<void> {
  const { setDay: _setDay, ...changes } = input;
  await db.insert(farmTraps).values({ id, ...input, byId: by.id, byName: by.name }).onConflictDoUpdate({ target: farmTraps.id, set: { ...changes, updatedAt: new Date() } });
}

export async function findTrap(id: string) {
  const [trap] = await db.select().from(farmTraps).where(eq(farmTraps.id, id));
  return trap ?? null;
}

/** The trap goes off the map; its records stay. */
export async function removeTrap(id: string): Promise<void> {
  await db.update(farmTraps).set({ removedAt: new Date() }).where(eq(farmTraps.id, id));
}

/** False when there is no such trap. Sending the same id again changes nothing. */
export async function addTrapCheck(id: string, trapId: string, input: TrapCheckInput, by: By): Promise<boolean> {
  const [trap] = await db.select({ id: farmTraps.id }).from(farmTraps).where(eq(farmTraps.id, trapId));
  if (!trap) return false;
  await db.insert(farmTrapChecks).values({ id, trapId, ...input, byId: by.id, byName: by.name }).onConflictDoNothing();
  return true;
}

export async function findTrapCheck(id: string) {
  const [check] = await db.select().from(farmTrapChecks).where(eq(farmTrapChecks.id, id));
  return check ?? null;
}

export async function removeTrapCheck(id: string): Promise<void> {
  await db.delete(farmTrapChecks).where(eq(farmTrapChecks.id, id));
}

type News = { what: string; name: string; day?: string; note?: string };
async function findNews(id: string) {
  const [row] = await db.select().from(farmFieldNews).where(eq(farmFieldNews.id, id));
  return row ? { what: row.what, unseen: row.seenAt === null } : null;
}
async function tell(id: string, news: News, by: By): Promise<void> {
  const values = { day: "", note: "", ...news, byName: by.name, at: new Date(), seenAt: null };
  await db.insert(farmFieldNews).values({ id, ...values }).onConflictDoUpdate({ target: farmFieldNews.id, set: values });
}
/** Something new that goes again before it was seen is no news at all. */
async function tellGone(id: string, news: News, by: By): Promise<void> {
  const known = await findNews(id);
  if (known?.unseen && known.what !== "changed") await db.delete(farmFieldNews).where(eq(farmFieldNews.id, id));
  else await tell(id, news, by);
}

async function tickNews(id: string): Promise<News | null> {
  const mark = await findPlantMark(id);
  if (!mark) return null;
  const [place] = await db.select({ name: farmPlaces.name }).from(farmPlaces).where(eq(farmPlaces.id, mark.placeId));
  const plants = mark.counts.reduce((sum, count) => sum + count.plants, 0);
  return { what: mark.kind, name: place?.name ?? "", day: mark.day, note: [plants && `${plants.toLocaleString("en-NZ")} plants`, mark.note].filter(Boolean).join(". ") };
}

/** Tells Harnold about a tick, once. */
export async function tellTick(id: string, by: By): Promise<void> {
  const news = await tickNews(id);
  if (news && !await findNews(id)) await tell(id, news, by);
}

/** To run before the tick goes. */
export async function tellTickGone(id: string, by: By): Promise<void> {
  const news = await tickNews(id);
  if (news) await tellGone(id, { ...news, what: "off" }, by);
}

/** A trap changed before it was seen is still a new trap. */
export async function tellTrap(id: string, by: By): Promise<void> {
  const [trap, known] = await Promise.all([findTrap(id), findNews(id)]);
  if (!trap) return;
  const isNew = known ? known.what === "set" && known.unseen : trap.byId === by.id;
  await tell(id, { what: isNew ? "set" : "changed", name: trap.name }, by);
}

export async function tellTrapGone(id: string, by: By): Promise<void> {
  const trap = await findTrap(id);
  if (trap) await tellGone(id, { what: "gone", name: trap.name }, by);
}

/** What Harnold has not seen yet, oldest first. */
export async function readFieldNews() {
  const rows = await db.select().from(farmFieldNews).where(isNull(farmFieldNews.seenAt)).orderBy(farmFieldNews.at);
  return rows.map(({ seenAt: _seenAt, at, ...news }) => ({ ...news, at: at.toISOString() }));
}

export async function markFieldNewsSeen(id: string): Promise<void> {
  await db.update(farmFieldNews).set({ seenAt: new Date() }).where(eq(farmFieldNews.id, id));
}
