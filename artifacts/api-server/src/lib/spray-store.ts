import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, farmSprayBlocks, farmSprayMixes, farmSprayProducts, farmSprayRecords, farmSprayRules, type FarmSprayRecord } from "@workspace/db";
import { defaultSprayRules, withFacts, type SprayRate, type SprayRule, type SprayUnit } from "@workspace/planner-rules";
import type { BlockFacts } from "./spray-prefill";
import type { MixLine, StoredProduct } from "./spray-records";

const num = (value: string | null): number | null => (value === null || value === undefined ? null : Number(value));

export async function getProducts(): Promise<StoredProduct[]> {
  const rows = await db.select().from(farmSprayProducts).orderBy(farmSprayProducts.position, farmSprayProducts.name);
  return rows.map((row) => withFacts({
    id: row.id, name: row.name, unit: row.unit === "kg" ? "kg" as const : "L" as const, tags: row.tags ?? [], approved: row.approved,
    approvalNote: row.approvalNote, copperFraction: num(row.copperFraction), hidden: row.hidden, source: row.source,
    rates: (row.rates ?? []).map((rate) => ({ label: rate.label, amount: rate.amount, unit: rate.unit as SprayUnit })),
    phLow: num(row.phLow), phHigh: num(row.phHigh), phNote: row.phNote, howTo: row.howTo,
  }));
}

type Counts = { id: string; onHand: string | null; lowAt: string | null };

/** Stock counts live on the product rows, so a saved list keeps them by id. */
export function keepCounts<T extends { id: string }>(rows: T[], before: Counts[]): Array<T & { onHand: string | null; lowAt: string | null }> {
  return rows.map((row) => {
    const old = before.find((counts) => counts.id === row.id);
    return { ...row, onHand: old?.onHand ?? null, lowAt: old?.lowAt ?? null };
  });
}

type Facts = { id: string; phLow: string | null; phHigh: string | null; phNote: string | null; howTo: string | null };

/**
 * The pH and instructions to store. A figure that is just the published one is
 * left empty, so a later correction in the app still reaches it. A phone on an
 * older version sends none: what is stored stays.
 */
export function factsToStore(product: StoredProduct, before: Facts[]): Omit<Facts, "id"> {
  const old = before.find((row) => row.id === product.id);
  const published = withFacts({ name: product.name });
  const text = (value: number | null | undefined) => (value === null || value === undefined ? null : String(value));
  const ownPh = product.phNote === undefined
    ? { phLow: old?.phLow ?? null, phHigh: old?.phHigh ?? null, phNote: old?.phNote ?? null }
    : (product.phLow ?? null) === published.phLow && (product.phHigh ?? null) === published.phHigh && product.phNote === published.phNote
      ? { phLow: null, phHigh: null, phNote: null }
      : { phLow: text(product.phLow), phHigh: text(product.phHigh), phNote: product.phNote };
  const howTo = product.howTo === undefined ? old?.howTo ?? null : product.howTo === published.howTo ? null : product.howTo;
  return { ...ownPh, howTo };
}

/** Replaces the stock list, keeping counts. */
export async function saveProducts(products: StoredProduct[]): Promise<StoredProduct[]> {
  await db.transaction(async (tx) => {
    const before = await tx.select({ id: farmSprayProducts.id, onHand: farmSprayProducts.onHand, lowAt: farmSprayProducts.lowAt,
      phLow: farmSprayProducts.phLow, phHigh: farmSprayProducts.phHigh, phNote: farmSprayProducts.phNote, howTo: farmSprayProducts.howTo }).from(farmSprayProducts);
    await tx.delete(farmSprayProducts);
    if (products.length) {
      await tx.insert(farmSprayProducts).values(keepCounts(products.map((product, position) => ({
        id: product.id, name: product.name.trim(), unit: product.unit, tags: product.tags, approved: product.approved,
        approvalNote: product.approvalNote, copperFraction: product.copperFraction === null ? null : String(product.copperFraction),
        hidden: product.hidden, source: product.source ?? "manual", rates: product.rates ?? [], ...factsToStore(product, before), position, updatedAt: new Date(),
      })), before));
    }
  });
  return getProducts();
}

function ruleFromRow(row: typeof farmSprayRules.$inferSelect): SprayRule {
  return {
    id: row.id, kind: row.kind as SprayRule["kind"], tagsA: row.tagsA ?? [], tagsB: row.tagsB ?? [], days: row.days,
    places: row.places ?? [], bothWays: row.bothWays, message: row.message, on: row.on,
    ...(row.level === "caution" || row.level === "danger" ? { level: row.level } : {}),
    ...(row.fromDay ? { from: row.fromDay } : {}),
    ...(row.toDay ? { to: row.toDay } : {}),
  };
}

function ruleValues(rules: SprayRule[]) {
  return rules.map(({ level, from, to, ...rule }, position) => ({ ...rule, level: level ?? "", fromDay: from ?? "", toDay: to ?? "", position }));
}

/** The farm rules; the defaults from the Rules tab go in the first time. */
export async function getRules(): Promise<SprayRule[]> {
  const rows = await db.select().from(farmSprayRules).orderBy(farmSprayRules.position);
  if (rows.length) return rows.map(ruleFromRow);
  const defaults = defaultSprayRules();
  await db.insert(farmSprayRules).values(ruleValues(defaults)).onConflictDoNothing();
  return defaults;
}

export async function saveRules(rules: SprayRule[]): Promise<SprayRule[]> {
  await db.transaction(async (tx) => {
    await tx.delete(farmSprayRules);
    if (rules.length) await tx.insert(farmSprayRules).values(ruleValues(rules));
  });
  const rows = await db.select().from(farmSprayRules).orderBy(farmSprayRules.position);
  return rows.map(ruleFromRow);
}

export async function getBlocks(): Promise<Array<{ placeId: string; crop: string; areaHa: number | null }>> {
  const rows = await db.select().from(farmSprayBlocks);
  return rows.map((row) => ({ placeId: row.placeId, crop: row.crop, areaHa: num(row.areaHa) }));
}

/** Everything known about the blocks, for filling in a BioGro record. */
export async function getBlockFacts(): Promise<BlockFacts[]> {
  const rows = await db.select().from(farmSprayBlocks);
  return rows.map(({ updatedAt: _updatedAt, ...row }) => ({ ...row, areaHa: num(row.areaHa) }));
}

export async function saveBlocks(blocks: Array<{ placeId: string; crop: string; areaHa: number | null; trees?: string }>): Promise<void> {
  for (const block of blocks.filter((item) => item.placeId)) {
    const values = { crop: block.crop, areaHa: block.areaHa === null ? null : String(block.areaHa), ...(block.trees === undefined ? {} : { trees: block.trees.trim() }), updatedAt: new Date() };
    await db.insert(farmSprayBlocks).values({ placeId: block.placeId, ...values }).onConflictDoUpdate({ target: farmSprayBlocks.placeId, set: values });
  }
}

export type SprayRecordOut = Omit<FarmSprayRecord, "tankLitres" | "tanks" | "sentAt" | "createdAt"> & {
  tankLitres: number; tanks: number; sentAt: string | null; createdAt: string;
};

function recordFromRow(row: FarmSprayRecord): SprayRecordOut {
  return {
    ...row,
    status: row.status === "sending" ? "waiting" : row.status,
    tankLitres: Number(row.tankLitres), tanks: Number(row.tanks),
    sentAt: row.status === "sent" && row.sentAt ? row.sentAt.toISOString() : null, createdAt: row.createdAt.toISOString(),
  };
}

export async function recentRecords(since: string): Promise<SprayRecordOut[]> {
  const rows = await db.select().from(farmSprayRecords).where(gte(farmSprayRecords.date, since));
  return rows.map(recordFromRow);
}

type NewRecord = Omit<SprayRecordOut, "id" | "status" | "target" | "justification" | "sentAt" | "sentByName" | "createdAt">;

/** Stores a record once per id; a resend from the phone returns what is stored. */
export async function storeRecord(id: string, record: NewRecord): Promise<SprayRecordOut> {
  await db.insert(farmSprayRecords).values({ ...record, id, tankLitres: String(record.tankLitres), tanks: String(record.tanks) }).onConflictDoNothing();
  const [row] = await db.select().from(farmSprayRecords).where(eq(farmSprayRecords.id, id));
  return recordFromRow(row);
}

export async function findRecord(id: string): Promise<SprayRecordOut | null> {
  const [row] = await db.select().from(farmSprayRecords).where(eq(farmSprayRecords.id, id));
  return row ? recordFromRow(row) : null;
}

export async function listRecords(status?: string): Promise<SprayRecordOut[]> {
  const rows = await db.select().from(farmSprayRecords)
    .where(status === "waiting" ? inArray(farmSprayRecords.status, ["waiting", "sending"]) : status ? eq(farmSprayRecords.status, status) : undefined)
    .orderBy(desc(farmSprayRecords.createdAt)).limit(200);
  return rows.map(recordFromRow);
}

/** A send that has not finished after this long (a restart mid-send) can be taken again. */
const STALE_CLAIM_MS = 5 * 60_000;

/**
 * Takes a waiting record for sending, so two clicks can't write the diary twice.
 * While sending, sentAt holds the time of the claim.
 */
export async function claimForSending(id: string): Promise<SprayRecordOut | null> {
  const stale = new Date(Date.now() - STALE_CLAIM_MS);
  const [row] = await db.update(farmSprayRecords).set({ status: "sending", sentAt: new Date() })
    .where(and(eq(farmSprayRecords.id, id), or(
      eq(farmSprayRecords.status, "waiting"),
      and(eq(farmSprayRecords.status, "sending"), or(isNull(farmSprayRecords.sentAt), lt(farmSprayRecords.sentAt, stale))),
    ))).returning();
  return row ? recordFromRow(row) : null;
}

export async function finishSending(id: string, values: {
  status: "sent" | "waiting"; date?: string; sentByName?: string; target?: string; justification?: string; weather?: string;
  blocks?: FarmSprayRecord["blocks"];
}): Promise<SprayRecordOut> {
  const [row] = await db.update(farmSprayRecords).set({
    ...values, sentAt: values.status === "sent" ? new Date() : null,
  }).where(eq(farmSprayRecords.id, id)).returning();
  return recordFromRow(row);
}

export async function markNotApplied(id: string): Promise<SprayRecordOut | null> {
  const [row] = await db.update(farmSprayRecords).set({ status: "not-applied" })
    .where(and(eq(farmSprayRecords.id, id), inArray(farmSprayRecords.status, ["waiting", "not-applied"]))).returning();
  return row ? recordFromRow(row) : null;
}

/** BioGro records per job, for the Record input button. */
export async function recordCounts(taskIds: string[]): Promise<Map<string, number>> {
  if (!taskIds.length) return new Map();
  const rows = await db.select({ taskId: farmSprayRecords.taskId, count: sql<number>`count(*)::int` }).from(farmSprayRecords)
    .where(and(inArray(farmSprayRecords.taskId, taskIds), sql`${farmSprayRecords.status} <> 'not-applied'`)).groupBy(farmSprayRecords.taskId);
  return new Map(rows.map((row) => [row.taskId, Number(row.count)]));
}

export type SavedMix = { id: string; name: string; notes: string; items: MixLine[]; updatedAt: string };

function mixFromRow(row: typeof farmSprayMixes.$inferSelect): SavedMix {
  return { id: row.id, name: row.name, notes: row.notes, items: (row.items ?? []) as MixLine[], updatedAt: row.updatedAt.toISOString() };
}

export async function listMixes(): Promise<SavedMix[]> {
  return (await db.select().from(farmSprayMixes).orderBy(farmSprayMixes.name)).map(mixFromRow);
}

export async function findMix(id: string): Promise<SavedMix | null> {
  const [row] = await db.select().from(farmSprayMixes).where(eq(farmSprayMixes.id, id));
  return row ? mixFromRow(row) : null;
}

export async function saveMix(id: string, mix: Omit<SavedMix, "id" | "updatedAt">): Promise<SavedMix> {
  const values = { name: mix.name, notes: mix.notes, items: mix.items, updatedAt: new Date() };
  const [row] = await db.insert(farmSprayMixes).values({ id, ...values })
    .onConflictDoUpdate({ target: farmSprayMixes.id, set: values }).returning();
  return mixFromRow(row);
}

export async function deleteMix(id: string): Promise<void> {
  await db.delete(farmSprayMixes).where(eq(farmSprayMixes.id, id));
}
