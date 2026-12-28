import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * The shapes on the farm map, per layer, in one row. Loaded from Atlas into the
 * database only; never committed, because the repo is public.
 */
export const farmMap = pgTable("farm_map", {
  id: integer("id").primaryKey(),
  /** GeoJSON features per layer key; the keys are in planner-rules' MAP_LAYERS. */
  layers: jsonb("layers").$type<Record<string, unknown[]>>().notNull().default({}),
  atlasLink: text("atlas_link").notNull().default(""),
  /** The id of the planting plan Google Sheet: its mixes give the species per area. */
  plantingSheetId: text("planting_sheet_id").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
