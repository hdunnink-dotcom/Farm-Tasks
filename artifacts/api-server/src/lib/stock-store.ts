import { randomUUID } from "crypto";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db, farmSprayProducts, farmStockFlags, farmStockMoves } from "@workspace/db";
import { isLow, toStockUnit, type SprayUnit, type StockUnit } from "@workspace/planner-rules";
import { logger } from "./logger";

export type StockBy = { id: string; name: string };
export type StockItem = { productId: string; name: string; unit: StockUnit; onHand: number | null; lowAt: number | null; low: boolean };
export type StockFlag = {
  id: string; productId: string; productName: string; status: "needed" | "ordered" | "arrived" | "closed"; note: string;
  raisedByName: string; source: "crew" | "count"; createdAt: string; orderedAt: string | null;
};
export type StockList = { items: StockItem[]; flags: StockFlag[] };
export type StockLine = { productId: string; amount: number; unit: SprayUnit };
export type StockReason = "sprayed" | "used" | "arrived" | "count";

export const OPEN = ["needed", "ordered"];
const NOTE_MAX = 300;
const num = (value: string | null): number | null => (value === null || value === undefined ? null : Number(value));
const text = (value: number | null): string | null => (value === null ? null : String(value));
const round = (value: number) => Number(value.toPrecision(9));

/** Count after a change. Never below 0; an uncounted product stays uncounted. */
export function nextOnHand(current: number | null, change: number): number | null {
  return current === null ? null : Math.max(0, round(current + change));
}

/** Count after an order arrives: added on, or the count when there was none. */
export function arrivedOnHand(current: number | null, amount: number | null): number | null {
  if (amount === null) return current;
  return current === null ? amount : round(current + amount);
}

/** A count at or under its low level goes on the To order list, once. */
export function needsCountFlag(onHand: number | null, lowAt: number | null, hasOpenFlag: boolean): boolean {
  return isLow(onHand, lowAt) && !hasOpenFlag;
}

/** A second "Running low" adds its note to the first. */
export function appendNote(old: string, note: string): string {
  const extra = note.trim();
  if (!extra) return old;
  return (old ? `${old} / ${extra}` : extra).slice(0, NOTE_MAX);
}

export function flagOut(row: typeof farmStockFlags.$inferSelect): StockFlag {
  return {
    id: row.id, productId: row.productId, productName: row.productName, status: row.status as StockFlag["status"],
    note: row.note, raisedByName: row.raisedByName, source: row.source === "count" ? "count" : "crew",
    createdAt: row.createdAt.toISOString(), orderedAt: row.orderedAt ? row.orderedAt.toISOString() : null,
  };
}

export async function listStock(): Promise<StockList> {
  const [products, flags] = await Promise.all([
    db.select().from(farmSprayProducts).where(eq(farmSprayProducts.hidden, false)).orderBy(farmSprayProducts.position, farmSprayProducts.name),
    db.select().from(farmStockFlags).where(and(inArray(farmStockFlags.status, OPEN), ne(farmStockFlags.productId, ""))).orderBy(farmStockFlags.createdAt),
  ]);
  return {
    items: products.map((row) => {
      const onHand = num(row.onHand);
      const lowAt = num(row.lowAt);
      return { productId: row.id, name: row.name, unit: row.unit === "kg" ? "kg" : "L", onHand, lowAt, low: isLow(onHand, lowAt) };
    }),
    flags: flags.map(flagOut),
  };
}

async function openFlag(productId: string) {
  const [row] = await db.select().from(farmStockFlags)
    .where(and(eq(farmStockFlags.productId, productId), inArray(farmStockFlags.status, OPEN))).limit(1);
  return row ?? null;
}

async function flagIfLow(productId: string, productName: string, onHand: number | null, lowAt: number | null): Promise<void> {
  if (!isLow(onHand, lowAt)) return;
  if (!needsCountFlag(onHand, lowAt, Boolean(await openFlag(productId)))) return;
  await db.insert(farmStockFlags).values({ id: randomUUID(), productId, productName, source: "count", raisedByName: "Stock count" });
}

/** Harnold's count and low level. False when there is no such product. */
export async function setStock(productId: string, values: { onHand: number | null; lowAt: number | null }, by: StockBy): Promise<boolean> {
  const [product] = await db.select().from(farmSprayProducts).where(eq(farmSprayProducts.id, productId)).limit(1);
  if (!product) return false;
  const before = num(product.onHand);
  await db.update(farmSprayProducts)
    .set({ onHand: text(values.onHand), lowAt: text(values.lowAt), updatedAt: new Date() })
    .where(eq(farmSprayProducts.id, productId));
  await flagIfLow(productId, product.name, values.onHand, values.lowAt);
  if (values.onHand !== null && values.onHand !== before) {
    await db.insert(farmStockMoves).values({
      id: randomUUID(), productId, productName: product.name, change: String(round(values.onHand - (before ?? 0))), reason: "count",
      byId: by.id, byName: by.name,
    });
  }
  return true;
}

/**
 * Takes what was used off the counts. A record already taken off is skipped,
 * so a resend never takes it off twice. Uncounted products and amounts whose
 * unit does not fit the product (L against kg) are left alone. A product that
 * is now low and has no open flag goes on the To order list.
 */
export async function takeOff(lines: StockLine[], reason: StockReason, ref: { taskId: string; recordId: string }, by: StockBy): Promise<void> {
  if (!lines.length) return;
  if (ref.recordId) {
    const [done] = await db.select({ id: farmStockMoves.id }).from(farmStockMoves).where(eq(farmStockMoves.recordId, ref.recordId)).limit(1);
    if (done) return;
  }
  const ids = [...new Set(lines.map((line) => line.productId))];
  const products = await db.select().from(farmSprayProducts).where(inArray(farmSprayProducts.id, ids));
  const totals = new Map<string, number>();
  for (const line of lines) {
    const product = products.find((row) => row.id === line.productId);
    if (!product) continue;
    const amount = toStockUnit(line.amount, line.unit, product.unit === "kg" ? "kg" : "L");
    if (amount === null) {
      logger.warn({ productId: line.productId, unit: line.unit, stockUnit: product.unit }, "Stock not taken off: the unit does not fit");
      continue;
    }
    totals.set(product.id, round((totals.get(product.id) ?? 0) + amount));
  }
  for (const [productId, amount] of totals) {
    if (amount <= 0) continue;
    const [after] = await db.update(farmSprayProducts)
      .set({ onHand: sql`greatest(${farmSprayProducts.onHand} - ${String(amount)}::numeric, 0)`, updatedAt: new Date() })
      .where(and(eq(farmSprayProducts.id, productId), sql`${farmSprayProducts.onHand} is not null`))
      .returning();
    if (!after) continue;
    await db.insert(farmStockMoves).values({
      id: randomUUID(), productId, productName: after.name, change: String(-amount), reason,
      taskId: ref.taskId, recordId: ref.recordId, byId: by.id, byName: by.name,
    });
    await flagIfLow(productId, after.name, num(after.onHand), num(after.lowAt));
  }
}

/** "Running low". An open flag for the product gets the note added; null when there is no such product. */
export async function raiseFlag(productId: string, note: string, by: StockBy, source: "crew" | "count"): Promise<StockFlag | null> {
  const [product] = await db.select().from(farmSprayProducts).where(eq(farmSprayProducts.id, productId)).limit(1);
  if (!product) return null;
  const open = await openFlag(productId);
  if (open) {
    const [row] = await db.update(farmStockFlags).set({ note: appendNote(open.note, note) }).where(eq(farmStockFlags.id, open.id)).returning();
    return flagOut(row);
  }
  const [row] = await db.insert(farmStockFlags).values({
    id: randomUUID(), productId, productName: product.name, note: appendNote("", note), raisedById: by.id, raisedByName: by.name, source,
  }).returning();
  return flagOut(row);
}

/** False when the flag is not open. */
export async function orderFlag(flagId: string): Promise<boolean> {
  const rows = await db.update(farmStockFlags).set({ status: "ordered", orderedAt: new Date() })
    .where(and(eq(farmStockFlags.id, flagId), inArray(farmStockFlags.status, OPEN))).returning();
  return rows.length > 0;
}

/** The moves that came from one line of the shopping list. */
export const boughtRecord = (flagId: string) => `shopping:${flagId}`;

/** It came in, or was bought: the amount goes on the count (or is the count). False when it is not in one of these states. */
export async function arriveFlag(flagId: string, amount: number | null, by: StockBy, at = new Date(), from = OPEN): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [flag] = await tx.update(farmStockFlags).set({ status: "arrived", closedAt: at, closedByName: by.name })
      .where(and(eq(farmStockFlags.id, flagId), inArray(farmStockFlags.status, from))).returning();
    if (!flag) return false;
    if (!flag.productId || amount === null || amount <= 0) return true;
    const [product] = await tx.select().from(farmSprayProducts).where(eq(farmSprayProducts.id, flag.productId)).limit(1).for("update");
    if (!product) return true;
    await tx.update(farmSprayProducts).set({ onHand: text(arrivedOnHand(num(product.onHand), amount)), updatedAt: new Date() })
      .where(eq(farmSprayProducts.id, product.id));
    await tx.insert(farmStockMoves).values({
      id: randomUUID(), productId: product.id, productName: product.name, change: String(amount), reason: "arrived", recordId: boughtRecord(flagId), byId: by.id, byName: by.name,
    });
    return true;
  });
}

/** Off the To order list without ordering. False when the flag is not open. */
export async function closeFlag(flagId: string): Promise<boolean> {
  const rows = await db.update(farmStockFlags).set({ status: "closed", closedAt: new Date() })
    .where(and(eq(farmStockFlags.id, flagId), inArray(farmStockFlags.status, OPEN))).returning();
  return rows.length > 0;
}
