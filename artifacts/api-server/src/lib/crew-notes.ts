import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, farmTaskNotes } from "@workspace/db";

export type CrewNoteRecord = { id: string; taskId: string; taskTitle: string; memberId: string; memberName: string; text: string; createdAt: string };

function fromRow(row: typeof farmTaskNotes.$inferSelect): CrewNoteRecord {
  return {
    id: row.id, taskId: row.taskId, taskTitle: row.taskTitle, memberId: row.memberId, memberName: row.memberName,
    text: row.text, createdAt: row.createdAt.toISOString(),
  };
}

const OLDEST_MS = 14 * 24 * 60 * 60 * 1000;

/** When a note was written: the phone's own time when that makes sense, else now. */
export function noteTime(writtenAt: string | undefined, now: Date): Date {
  const written = writtenAt ? new Date(writtenAt) : now;
  const age = now.getTime() - written.getTime();
  return age >= 0 && age <= OLDEST_MS ? written : now;
}

/** Saves a note once, however often the phone sends it. Null when the id is someone else's note. */
export async function saveCrewNote(note: Omit<CrewNoteRecord, "createdAt"> & { writtenAt: Date; seen: boolean }): Promise<CrewNoteRecord | null> {
  const { writtenAt, seen, ...values } = note;
  await db.insert(farmTaskNotes).values({ ...values, createdAt: writtenAt, seenAt: seen ? new Date() : null }).onConflictDoNothing();
  const [row] = await db.select().from(farmTaskNotes)
    .where(and(eq(farmTaskNotes.id, note.id), eq(farmTaskNotes.memberId, note.memberId), eq(farmTaskNotes.taskId, note.taskId)));
  return row ? fromRow(row) : null;
}

export async function listCrewNotes(taskIds: string[]): Promise<Map<string, CrewNoteRecord[]>> {
  const notes = new Map<string, CrewNoteRecord[]>();
  if (!taskIds.length) return notes;
  const rows = await db.select().from(farmTaskNotes).where(inArray(farmTaskNotes.taskId, taskIds)).orderBy(asc(farmTaskNotes.createdAt));
  for (const row of rows) notes.set(row.taskId, [...(notes.get(row.taskId) ?? []), fromRow(row)]);
  return notes;
}

export async function newCrewNotes(): Promise<CrewNoteRecord[]> {
  return (await db.select().from(farmTaskNotes).where(isNull(farmTaskNotes.seenAt)).orderBy(asc(farmTaskNotes.createdAt))).map(fromRow);
}

export async function markCrewNoteSeen(id: string): Promise<boolean> {
  return (await db.update(farmTaskNotes).set({ seenAt: new Date() }).where(eq(farmTaskNotes.id, id)).returning({ id: farmTaskNotes.id })).length > 0;
}
