import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db, farmJobTimes, farmTaskPins } from "@workspace/db";
import { aucklandDate } from "@workspace/planner-rules";

export type TaskPinRecord = { memberId: string; memberName: string; taskId: string; pinnedAt: string };

function fromRow(row: typeof farmTaskPins.$inferSelect): TaskPinRecord {
  return { memberId: row.memberId, memberName: row.memberName, taskId: row.taskId, pinnedAt: row.pinnedAt.toISOString() };
}

const running = (memberId: string) => and(eq(farmJobTimes.memberId, memberId), isNull(farmJobTimes.endedAt));

/** One pin per person: a new pin replaces the old one. The time on each job is kept, to fill in the day's hours. */
export async function setPin(memberId: string, memberName: string, task: { id: string; task: string }, pinnedAt = new Date()): Promise<TaskPinRecord> {
  return db.transaction(async (tx) => {
    await tx.update(farmJobTimes).set({ endedAt: pinnedAt }).where(and(running(memberId), ne(farmJobTimes.taskId, task.id)));
    const [row] = await tx.insert(farmTaskPins).values({ memberId, memberName, taskId: task.id, pinnedAt })
      .onConflictDoUpdate({ target: farmTaskPins.memberId, set: { memberName, taskId: task.id, pinnedAt } })
      .returning();
    if (!row) throw new Error("Could not pin the job.");
    const [already] = await tx.select({ id: farmJobTimes.id }).from(farmJobTimes).where(running(memberId));
    if (!already) await tx.insert(farmJobTimes).values({ id: randomUUID(), memberId, taskId: task.id, taskTitle: task.task, workDate: aucklandDate(pinnedAt), startedAt: pinnedAt });
    return fromRow(row);
  });
}

export async function clearPin(memberId: string, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(farmJobTimes).set({ endedAt: now }).where(running(memberId));
    await tx.delete(farmTaskPins).where(eq(farmTaskPins.memberId, memberId));
  });
}

export async function clearPinsForTask(taskId: string, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(farmJobTimes).set({ endedAt: now }).where(and(eq(farmJobTimes.taskId, taskId), isNull(farmJobTimes.endedAt)));
    await tx.delete(farmTaskPins).where(eq(farmTaskPins.taskId, taskId));
  });
}

export async function listPins(): Promise<TaskPinRecord[]> {
  return (await db.select().from(farmTaskPins)).map(fromRow);
}
