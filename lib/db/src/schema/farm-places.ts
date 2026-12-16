import { sql } from "drizzle-orm";
import { boolean, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * Named places on the farm (paddocks, gullies, blocks, buildings) with their
 * Atlas shapes. Loaded from Atlas into the database only; never committed,
 * because the repo is public.
 */
export const farmPlaces = pgTable("farm_places", {
  id: text("id").primaryKey(),
  group: text("group").notNull().default("Other"),
  subgroup: text("subgroup").notNull().default(""),
  name: text("name").notNull(),
  geometry: jsonb("geometry"),
  latitude: text("latitude"),
  longitude: text("longitude"),
  hidden: boolean("hidden").notNull().default(false),
  /** "import" when the last Atlas import left it out, "harnold" when hidden by hand. */
  hiddenReason: text("hidden_reason").notNull().default(""),
  source: text("source").notNull().default("manual"),
  atlasRef: text("atlas_ref").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("farm_places_atlas_ref_idx").on(table.atlasRef).where(sql`${table.atlasRef} <> ''`),
]);
