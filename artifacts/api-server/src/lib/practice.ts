import { sql } from "drizzle-orm";
import type { Request, Response } from "express";

/**
 * A second copy of the app for the crew to try things in, with its own copy of
 * the data. It sends no mail and changes nothing outside itself.
 */
export const isPracticeCopy = (): boolean => process.env.PRACTICE_COPY?.trim() === "true";

export class PracticeCopyError extends Error {
  constructor() {
    super("This is the practice copy. It sends nothing and changes nothing outside the app.");
    this.name = "PracticeCopyError";
  }
}

/** Refuses what would reach real people. True when it has answered. */
export function refusedInPractice(_req: Request, res: Response): boolean {
  if (!isPracticeCopy()) return false;
  res.status(409).json({ error: new PracticeCopyError().message });
  return true;
}

/**
 * The copy starts only on a database marked as the practice one, so a wrong
 * address can never let the crew play in the real plan. The mark is a table.
 */
export async function requirePracticeDatabase(db: { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }): Promise<void> {
  if (!isPracticeCopy()) return;
  const { rows } = await db.execute(sql`select to_regclass('public.practice_copy') is not null as marked`);
  if ((rows[0] as { marked?: boolean } | undefined)?.marked !== true) {
    throw new Error("PRACTICE_COPY is on, but this is not the practice database. Point DATABASE_URL to the practice database.");
  }
}
