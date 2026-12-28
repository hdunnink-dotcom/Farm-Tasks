import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, farmPlantMarks, farmSettings, farmTaskCompletionEvents, farmTasks, farmTrapChecks, farmTraps, farmWorkEntries } from "@workspace/db";
import { aucklandDate, FIRST_ROUND, type PlantMark } from "@workspace/planner-rules";

type By = { id: string; name: string };
export type PlantMarkInput = Pick<PlantMark, "placeId" | "kind" | "day" | "note" | "taskId">;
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
      id: `job:${job.id}:${placeId}`, placeId, kind: job.done ? "released" : "part", day: worked ?? aucklandDate(at), note: "", byName: event?.completedByName ?? "",
      taskId: job.id, fromJob: true, at: at.toISOString(),
    }));
  });
}

export async function readPlantings(): Promise<{ releaseFrom: string; marks: PlantMark[] }> {
  const [rows, [settings]] = await Promise.all([
    db.select().from(farmPlantMarks), db.select({ from: farmSettings.releaseFrom }).from(farmSettings).where(eq(farmSettings.id, 1)),
  ]);
  const ticks = rows.map((row): PlantMark => ({
    id: row.id, placeId: row.placeId, kind: row.kind as PlantMark["kind"], day: row.day, note: row.note, byName: row.byName, taskId: row.taskId, fromJob: false, at: row.createdAt.toISOString(),
  }));
  const marks = [...ticks, ...await marksFromJobs(new Set(ticks.map(({ taskId }) => taskId).filter(Boolean)))];
  return { releaseFrom: settings?.from ?? FIRST_ROUND, marks: marks.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id)) };
}

/** Sending the same id again changes nothing. */
export async function addPlantMark(id: string, input: PlantMarkInput, by: By): Promise<void> {
  await db.insert(farmPlantMarks).values({ id, ...input, byId: by.id, byName: by.name }).onConflictDoNothing();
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

/** Sets a trap, or changes it. The day it was set stays. */
export async function saveTrap(id: string, input: TrapInput): Promise<void> {
  const { setDay: _setDay, ...changes } = input;
  await db.insert(farmTraps).values({ id, ...input }).onConflictDoUpdate({ target: farmTraps.id, set: { ...changes, updatedAt: new Date() } });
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
