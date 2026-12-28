import { randomUUID } from "crypto";
import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { db, farmSprayProducts, farmStockFlags, farmStockMoves } from "@workspace/db";
import { appendNote, arriveFlag, boughtRecord, OPEN, type StockBy } from "./stock-store";

/** One line of the shopping list, with what the stock list knows about the product. */
export type ShoppingRow = typeof farmStockFlags.$inferSelect & { unit: string | null; approved: boolean | null };
export type ShoppingInput = { id: string; name: string; amount?: string; shop?: string; neededBy?: string; note?: string; taskId?: string };
export type ShoppingMark = { status: "needed" | "ordered" | "bought" | "removed"; stockAmount: number | null; at: Date };

const SHOPS_KEPT = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

const rows = () => db.select({ flag: farmStockFlags, unit: farmSprayProducts.unit, approved: farmSprayProducts.approved })
  .from(farmStockFlags).leftJoin(farmSprayProducts, eq(farmSprayProducts.id, farmStockFlags.productId));
const out = ({ flag, unit, approved }: { flag: typeof farmStockFlags.$inferSelect; unit: string | null; approved: boolean | null }): ShoppingRow => ({ ...flag, unit, approved });

/** Shops used before, latest first, each written one way. */
async function shopsUsed(): Promise<string[]> {
  const used = await db.select({ shop: farmStockFlags.shop }).from(farmStockFlags).where(ne(farmStockFlags.shop, ""))
    .groupBy(farmStockFlags.shop).orderBy(desc(sql`max(${farmStockFlags.createdAt})`)).limit(SHOPS_KEPT);
  return used.map((row) => row.shop);
}

async function shopName(typed: string | undefined): Promise<string> {
  const shop = tidy(typed ?? "");
  if (!shop) return "";
  return (await shopsUsed()).find((used) => used.toLowerCase() === shop.toLowerCase()) ?? shop;
}

/** What is still to buy or on its way, and what was bought in the last day. */
export async function readShopping(now = new Date()): Promise<{ rows: ShoppingRow[]; shops: string[] }> {
  const [list, shops] = await Promise.all([
    rows().where(or(
      inArray(farmStockFlags.status, OPEN),
      and(eq(farmStockFlags.status, "arrived"), gte(farmStockFlags.closedAt, new Date(now.getTime() - DAY_MS))),
    )).orderBy(farmStockFlags.createdAt),
    shopsUsed(),
  ]);
  return { rows: list.map(out), shops };
}

export async function findShopping(id: string): Promise<ShoppingRow | null> {
  const [row] = await rows().where(eq(farmStockFlags.id, id)).limit(1);
  return row ? out(row) : null;
}

/** Puts something on the list. The name of a stock product is that product, which is only ever on the list once. */
export async function addShopping(input: ShoppingInput, by: StockBy): Promise<ShoppingRow> {
  const sent = await findShopping(input.id);
  if (sent) return sent;
  const name = tidy(input.name);
  const [product] = await db.select().from(farmSprayProducts)
    .where(and(eq(farmSprayProducts.hidden, false), sql`lower(${farmSprayProducts.name}) = ${name.toLowerCase()}`)).limit(1);
  const extra = { amount: tidy(input.amount ?? ""), shop: await shopName(input.shop), neededBy: input.neededBy ?? "", taskId: input.taskId ?? "" };
  const note = (input.note ?? "").trim();
  if (product) {
    const [open] = await db.select().from(farmStockFlags).where(and(eq(farmStockFlags.productId, product.id), inArray(farmStockFlags.status, OPEN))).limit(1);
    if (open) {
      await db.update(farmStockFlags).set({
        amount: extra.amount || open.amount, shop: open.shop || extra.shop, neededBy: open.neededBy || extra.neededBy, taskId: open.taskId || extra.taskId,
        note: open.note.includes(note) ? open.note : appendNote(open.note, note),
      }).where(eq(farmStockFlags.id, open.id));
      return (await findShopping(open.id))!;
    }
  }
  await db.insert(farmStockFlags).values({
    id: input.id, productId: product?.id ?? "", productName: product?.name ?? name, raisedById: by.id, raisedByName: by.name, note, ...extra,
  }).onConflictDoNothing();
  return (await findShopping(input.id))!;
}

/** Null when it is no longer to be bought. A stock product keeps its name. */
export async function changeShopping(id: string, change: Partial<Omit<ShoppingInput, "id" | "taskId">>): Promise<ShoppingRow | null> {
  const current = await findShopping(id);
  if (!current || !OPEN.includes(current.status)) return null;
  await db.update(farmStockFlags).set({
    productName: current.productId || change.name === undefined ? current.productName : tidy(change.name),
    amount: change.amount === undefined ? current.amount : tidy(change.amount),
    shop: change.shop === undefined ? current.shop : await shopName(change.shop),
    neededBy: change.neededBy ?? current.neededBy,
    note: change.note === undefined ? current.note : change.note.trim(),
  }).where(eq(farmStockFlags.id, id));
  return findShopping(id);
}

/** Puts something bought, ordered or taken off back on the list, and takes what it added off the count. */
async function putBack(id: string, by: StockBy): Promise<void> {
  await db.transaction(async (tx) => {
    const [flag] = await tx.select().from(farmStockFlags).where(eq(farmStockFlags.id, id)).for("update");
    if (!flag || flag.status === "needed") return;
    // A low count may have put the product on the list again since.
    const again = flag.productId ? await tx.select({ id: farmStockFlags.id }).from(farmStockFlags)
      .where(and(eq(farmStockFlags.productId, flag.productId), inArray(farmStockFlags.status, OPEN), ne(farmStockFlags.id, id))).limit(1) : [];
    await tx.update(farmStockFlags).set(again.length ? { status: "closed" } : { status: "needed", orderedAt: null, closedAt: null, closedByName: "" }).where(eq(farmStockFlags.id, id));
    if (flag.status !== "arrived" || !flag.productId) return;
    const moves = await tx.select().from(farmStockMoves).where(eq(farmStockMoves.productId, flag.productId));
    const mine = moves.filter((move) => move.recordId === boughtRecord(id));
    const added = Number(mine.reduce((sum, move) => sum + Number(move.change), 0).toPrecision(9));
    if (added <= 0) return;
    const [product] = await tx.select().from(farmSprayProducts).where(eq(farmSprayProducts.id, flag.productId)).for("update");
    if (!product || product.onHand === null) return;
    const left = Math.max(0, Number((Number(product.onHand) - added).toPrecision(9)));
    // Nobody counted it before, so there is still no count.
    const uncounted = left === 0 && product.onHand !== null && Number(mine[0]!.change) === Number(product.onHand);
    await tx.update(farmSprayProducts).set({ onHand: uncounted ? null : String(left), updatedAt: new Date() }).where(eq(farmSprayProducts.id, product.id));
    await tx.insert(farmStockMoves).values({
      id: randomUUID(), productId: product.id, productName: product.name, change: String(-added), reason: "arrived", recordId: boughtRecord(id), byId: by.id, byName: by.name,
    });
  });
}

/** Ticks it off or puts it back. Sending the same again changes nothing; false when there is no such thing. */
export async function markShopping(id: string, mark: ShoppingMark, by: StockBy): Promise<boolean> {
  if (!(await findShopping(id))) return false;
  const at = eq(farmStockFlags.id, id);
  if (mark.status === "bought") await arriveFlag(id, mark.stockAmount, by, mark.at, [...OPEN, "closed"]);
  else if (mark.status === "ordered") await db.update(farmStockFlags).set({ status: "ordered", orderedAt: mark.at }).where(and(at, eq(farmStockFlags.status, "needed")));
  else if (mark.status === "removed") await db.update(farmStockFlags).set({ status: "closed", closedAt: mark.at, closedByName: by.name }).where(and(at, inArray(farmStockFlags.status, OPEN)));
  else await putBack(id, by);
  return true;
}
