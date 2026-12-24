import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db, farmLists, farmListTicks } from "@workspace/db";
import { aucklandDate, editLines, listPeriod, periodBefore, type ListEvery } from "@workspace/planner-rules";

export type TickListRecord = {
  id: string; name: string; every: ListEvery; memberIds: string[]; period: string;
  lines: Array<{ id: string; text: string; tickedBy: string | null; tickedAt: string | null }>; missed: string[];
};
type ListRow = typeof farmLists.$inferSelect;
const everyOf = (row: ListRow): ListEvery => (row.every === "month" ? "month" : "week");
const isFor = (row: ListRow, memberId: string) => !row.memberIds.length || row.memberIds.includes(memberId);
const ticksOf = (listId: string, period: string) => db.select().from(farmListTicks).where(and(eq(farmListTicks.listId, listId), eq(farmListTicks.period, period)));

/** The lists for one person; with everything, every list and what was left open last time. */
export async function listTickLists(memberId: string, everything: boolean, now = new Date()): Promise<TickListRecord[]> {
  const today = aucklandDate(now);
  const rows = (await db.select().from(farmLists).orderBy(asc(farmLists.createdAt))).filter((row) => everything || isFor(row, memberId));
  return Promise.all(rows.map(async (row) => {
    const every = everyOf(row);
    const period = listPeriod(every, today);
    const last = periodBefore(every, period);
    const [ticks, lastTicks] = await Promise.all([ticksOf(row.id, period), everything ? ticksOf(row.id, last) : []]);
    const done = new Set(lastTicks.map((tick) => tick.itemId));
    return {
      id: row.id, name: row.name, every, memberIds: row.memberIds, period,
      lines: row.items.map(({ id, text }) => {
        const tick = ticks.find((item) => item.itemId === id);
        return { id, text, tickedBy: tick ? tick.memberName || "Someone" : null, tickedAt: tick?.tickedAt.toISOString() ?? null };
      }),
      // A line that wasn't on the list yet can't have been missed.
      missed: everything ? row.items.filter((line) => !done.has(line.id) && listPeriod(every, line.addedOn) <= last).map((line) => line.text) : [],
    };
  }));
}

/** Makes or changes a list. Changing between weekly and monthly starts its lines afresh. */
export async function saveTickList(id: string, input: { name: string; every: ListEvery; lines: string[]; memberIds: string[] }, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(farmLists).where(eq(farmLists.id, id)).for("update");
    const items = editLines(before && everyOf(before) === input.every ? before.items : [], input.lines, aucklandDate(now), randomUUID);
    const values = { name: input.name, every: input.every, items, memberIds: input.memberIds, updatedAt: now };
    await tx.insert(farmLists).values({ id, ...values, createdAt: now }).onConflictDoUpdate({ target: farmLists.id, set: values });
  });
}

export async function deleteTickList(id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(farmListTicks).where(eq(farmListTicks.listId, id));
    await tx.delete(farmLists).where(eq(farmLists.id, id));
  });
}

export type TickResult = "saved" | "gone" | "notYours" | "closed";

/** Ticks a line, or takes the tick off. Only for the period that is on now or the one before, for a phone that had no signal. */
export async function setTick(tick: { listId: string; lineId: string; period: string; done: boolean; memberId: string; memberName: string; at: Date }, everything: boolean, now = new Date()): Promise<TickResult> {
  const [row] = await db.select().from(farmLists).where(eq(farmLists.id, tick.listId));
  if (!row || !row.items.some((line) => line.id === tick.lineId)) return "gone";
  if (!everything && !isFor(row, tick.memberId)) return "notYours";
  const period = listPeriod(everyOf(row), aucklandDate(now));
  if (tick.period !== period && tick.period !== periodBefore(everyOf(row), period)) return "closed";
  const id = `${tick.listId}|${tick.lineId}|${tick.period}`;
  if (!tick.done) { await db.delete(farmListTicks).where(eq(farmListTicks.id, id)); return "saved"; }
  // The first to do it keeps the tick.
  await db.insert(farmListTicks).values({
    id, listId: tick.listId, itemId: tick.lineId, period: tick.period, memberId: tick.memberId, memberName: tick.memberName, tickedAt: tick.at,
  }).onConflictDoNothing();
  return "saved";
}
