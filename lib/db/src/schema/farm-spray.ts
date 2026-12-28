import { boolean, index, integer, jsonb, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Products held for spraying, from the input register in the Master sheet or added by hand. */
export const farmSprayProducts = pgTable("farm_spray_products", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("L"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  approved: boolean("approved").notNull().default(false),
  approvalNote: text("approval_note").notNull().default(""),
  copperFraction: numeric("copper_fraction"),
  hidden: boolean("hidden").notNull().default(false),
  /** Rates per 100 L from the Inputs tab "Rate in use". */
  rates: jsonb("rates").$type<Array<{ label: string; amount: number; unit: string }>>().notNull().default([]),
  /** pH in water; with ph_note null the published figure is shown (planner-rules product facts). */
  phLow: numeric("ph_low"),
  phHigh: numeric("ph_high"),
  phNote: text("ph_note"),
  /** How to mix and use it; null shows the published instructions. */
  howTo: text("how_to"),
  source: text("source").notNull().default("manual"),
  position: integer("position").notNull().default(0),
  /** On hand in the product unit; null until Harnold counts it. */
  onHand: numeric("on_hand"),
  /** At or below this the product goes on the To order list. */
  lowAt: numeric("low_at"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Every change to a count: sprayed, used on a job, arrived or counted. */
export const farmStockMoves = pgTable("farm_stock_moves", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  productName: text("product_name").notNull().default(""),
  change: numeric("change").notNull(),
  reason: text("reason").notNull(),
  taskId: text("task_id").notNull().default(""),
  recordId: text("record_id").notNull().default(""),
  byId: text("by_id").notNull().default(""),
  byName: text("by_name").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("farm_stock_moves_product_idx").on(table.productId),
  index("farm_stock_moves_record_idx").on(table.recordId),
]);

/**
 * The shopping list. "Running low", a low count, or anything typed in or needed for a job,
 * until it is bought ("arrived") or taken off ("closed"). Without a product id it is not a stock product.
 */
export const farmStockFlags = pgTable("farm_stock_flags", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  productName: text("product_name").notNull().default(""),
  status: text("status").notNull().default("needed"),
  note: text("note").notNull().default(""),
  raisedById: text("raised_by_id").notNull().default(""),
  raisedByName: text("raised_by_name").notNull().default(""),
  source: text("source").notNull().default("crew"),
  /** As typed: "2 bags". */
  amount: text("amount").notNull().default(""),
  shop: text("shop").notNull().default(""),
  /** YYYY-MM-DD, or empty for the day of the job. */
  neededBy: text("needed_by").notNull().default(""),
  taskId: text("task_id").notNull().default(""),
  closedByName: text("closed_by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  orderedAt: timestamp("ordered_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (table) => [
  index("farm_stock_flags_status_idx").on(table.status),
]);

/** The farm's mixing rules. Seeded from the Rules tab; Harnold changes them in the app. */
export const farmSprayRules = pgTable("farm_spray_rules", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  tagsA: jsonb("tags_a").$type<string[]>().notNull().default([]),
  tagsB: jsonb("tags_b").$type<string[]>().notNull().default([]),
  days: integer("days").notNull().default(0),
  places: jsonb("places").$type<string[]>().notNull().default([]),
  bothWays: boolean("both_ways").notNull().default(false),
  message: text("message").notNull(),
  on: boolean("on").notNull().default(true),
  /** caution (orange) or danger (red); empty means by kind. */
  level: text("level").notNull().default(""),
  /** Season window as MM-DD. */
  fromDay: text("from_day").notNull().default(""),
  toDay: text("to_day").notNull().default(""),
  position: integer("position").notNull().default(0),
});

/** Mixes Harnold saves to reuse on jobs. A job keeps its own copy and a link (mixId). */
export const farmSprayMixes = pgTable("farm_spray_mixes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  notes: text("notes").notNull().default(""),
  items: jsonb("items").$type<Array<{ id: string; productId: string; name: string; amount: number; unit: string }>>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Why a product goes on this block, for the BioGro record. */
export type SprayReason = { productIds: string[]; target: string; reason: string };

/**
 * What is known about a block for its BioGro records. Crop and area are remembered from the last
 * record Harnold sent. A row whose id is not a place is found by its words in the job's name;
 * the row "any" holds the reasons for every block.
 */
export const farmSprayBlocks = pgTable("farm_spray_blocks", {
  placeId: text("place_id").primaryKey(),
  crop: text("crop").notNull().default(""),
  areaHa: numeric("area_ha"),
  /** "25 trees", as the diary has it. */
  trees: text("trees").notNull().default(""),
  /** The name for the diary, for a block that is not on the farm map. */
  name: text("name").notNull().default(""),
  words: jsonb("words").$type<string[]>().notNull().default([]),
  reasons: jsonb("reasons").$type<SprayReason[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SprayRecordBlock = { placeId: string; name: string; litres: number; crop: string; areaHa: number | null; trees?: string };
export type SprayRecordProduct = {
  productId: string; name: string; amount: number; unit: string; batch: string; tags: string[]; copperFraction: number | null;
};

/** A BioGro record from the crew, waiting for Harnold, then sent to the BioGro diary. */
export const farmSprayRecords = pgTable("farm_spray_records", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull().default(""),
  date: text("date").notNull(),
  operatorId: text("operator_id").notNull(),
  operatorName: text("operator_name").notNull().default(""),
  blocks: jsonb("blocks").$type<SprayRecordBlock[]>().notNull().default([]),
  products: jsonb("products").$type<SprayRecordProduct[]>().notNull().default([]),
  tankLitres: numeric("tank_litres").notNull(),
  tanks: numeric("tanks").notNull(),
  weather: text("weather").notNull().default(""),
  equipment: text("equipment").notNull().default(""),
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  checkedWithHarnold: boolean("checked_with_harnold").notNull().default(false),
  status: text("status").notNull().default("waiting"),
  target: text("target").notNull().default(""),
  justification: text("justification").notNull().default(""),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  sentByName: text("sent_by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("farm_spray_records_task_idx").on(table.taskId),
  index("farm_spray_records_status_idx").on(table.status),
]);

export type FarmSprayRecord = typeof farmSprayRecords.$inferSelect;
