import { eq } from "drizzle-orm";
import { db, farmTaskPins } from "@workspace/db";

export type TaskPinRecord = { memberId: string; memberName: string; taskId: string; pinnedAt: string };

function fromRow(row: typeof farmTaskPins.$inferSelect): TaskPinRecord {
  return { memberId: row.memberId, memberName: row.memberName, taskId: row.taskId, pinnedAt: row.pinnedAt.toISOString() };
}

/** One pin per person: a new pin replaces the old one. */
export async function setPin(memberId: string, memberName: string, taskId: string): Promise<TaskPinRecord> {
  const pinnedAt = new Date();
  const [row] = await db.insert(farmTaskPins).values({ memberId, memberName, taskId, pinnedAt })
    .onConflictDoUpdate({ target: farmTaskPins.memberId, set: { memberName, taskId, pinnedAt } })
    .returning();
  if (!row) throw new Error("Could not pin the job.");
  return fromRow(row);
}

export async function clearPin(memberId: string): Promise<void> {
  await db.delete(farmTaskPins).where(eq(farmTaskPins.memberId, memberId));
}

export async function clearPinsForTask(taskId: string): Promise<void> {
  await db.delete(farmTaskPins).where(eq(farmTaskPins.taskId, taskId));
}

export async function listPins(): Promise<TaskPinRecord[]> {
  return (await db.select().from(farmTaskPins)).map(fromRow);
}
