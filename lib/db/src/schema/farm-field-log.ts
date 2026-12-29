import { boolean, doublePrecision, index, jsonb, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** A planting area ticked off on the map: released, partly released, planted, partly planted, or not planted after all. */
export const farmPlantMarks = pgTable("farm_plant_marks", {
  /** Made on the phone, so a second send is stored once. */
  id: text("id").primaryKey(),
  placeId: text("place_id").notNull(),
  kind: text("kind").notNull(),
  /** Auckland date the work was done. */
  day: text("day").notNull(),
  note: text("note").notNull().default(""),
  /** The plants that really went in that day, per kind. */
  counts: jsonb("counts").$type<Array<{ name: string; common: string; plants: number }>>().notNull().default([]),
  /** The hand release job this tick finished. */
  taskId: text("task_id").notNull().default(""),
  byId: text("by_id").notNull(),
  byName: text("by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_plant_marks_place_idx").on(table.placeId)]);

/** Traps pinned on the farm map. One that was taken away stays, for its records. */
export const farmTraps = pgTable("farm_traps", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  /** Check it every so many days. */
  everyDays: integer("every_days").notNull(),
  note: text("note").notNull().default(""),
  /** Auckland date it was set. */
  setDay: text("set_day").notNull(),
  /** Who set it. The crew may change and take away only their own. */
  byId: text("by_id").notNull().default(""),
  byName: text("by_name").notNull().default(""),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One check of a trap. `caught` is empty when there was nothing in it. */
export const farmTrapChecks = pgTable("farm_trap_checks", {
  id: text("id").primaryKey(),
  trapId: text("trap_id").notNull(),
  /** Auckland date of the check. */
  day: text("day").notNull(),
  caught: text("caught").notNull().default(""),
  count: integer("count").notNull().default(0),
  newBait: boolean("new_bait").notNull().default(false),
  note: text("note").notNull().default(""),
  byId: text("by_id").notNull(),
  byName: text("by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_trap_checks_trap_idx").on(table.trapId)]);

/** What others ticked or set on the map, for Harnold to see. One line per tick or trap, about the last thing that happened to it. */
export const farmFieldNews = pgTable("farm_field_news", {
  /** The id of the tick or the trap. */
  id: text("id").primaryKey(),
  what: text("what").notNull(),
  /** The area or trap, as it was called then. */
  name: text("name").notNull().default(""),
  day: text("day").notNull().default(""),
  note: text("note").notNull().default(""),
  byName: text("by_name").notNull().default(""),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  seenAt: timestamp("seen_at", { withTimezone: true }),
});
