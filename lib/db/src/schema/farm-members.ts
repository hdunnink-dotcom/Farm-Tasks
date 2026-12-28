import { index, pgTable, text, timestamp, jsonb, boolean } from "drizzle-orm/pg-core";

export const farmMembers = pgTable("farm_members", {
  clerkId: text("clerk_id").primaryKey(),
  email: text("email").notNull().default(""),
  displayName: text("display_name").notNull().default(""),
  invitationId: text("invitation_id"),
  role: text("role").notNull().default("worker"),
  status: text("status").notNull().default("active"),
  /** Days of the week this person works, Sunday 0. Set by Harnold. */
  workDays: jsonb("work_days").$type<number[]>().notNull().default([2, 3, 4]),
  /** Only comes in for odd jobs: left out of the crew plan unless on a job that week. */
  oddJobs: boolean("odd_jobs").notNull().default(false),
  /** May tick things off the shopping list. Managers always may. */
  shops: boolean("shops").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [index("farm_members_status_idx").on(table.status)]);

export type FarmMember = typeof farmMembers.$inferSelect;