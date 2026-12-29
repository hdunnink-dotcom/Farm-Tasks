import { jsonb, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const farmSettings = pgTable("farm_settings", {
  id: integer("id").primaryKey().default(1),
  groups: jsonb("groups").$type<string[]>().notNull().default([
    "Farm management", "Gullies & Natives", "Orchards", "Property & Grounds", "Firewood", "Projects", "Others", "Yurts",
  ]),
  /** Types of work per main category, only for categories Harnold has edited. */
  workTypes: jsonb("work_types").$type<Record<string, string[]>>().notNull().default({}),
  locations: jsonb("locations").$type<string[]>().notNull().default([]),
  defaultGroup: text("default_group").notNull().default("Orchards"),
  defaultUrgency: text("default_urgency").notNull().default("Medium"),
  defaultLocation: text("default_location").notNull().default(""),
  /** The hand release round started on this day: only what was released since counts as done. */
  releaseFrom: text("release_from").notNull().default("2026-09-01"),
  /** When each person's jobs for the day go to their phone, farm time. Blank is off. */
  morningReminderAt: text("morning_reminder_at").notNull().default("07:00"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type FarmSettings = typeof farmSettings.$inferSelect;