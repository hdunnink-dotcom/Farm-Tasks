import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export type FarmTaskSubtask = { id: string; title: string; done: boolean };

/** PostgreSQL is the source of truth; Sheets is only a projection/export. */
export type FarmTaskMixItem = { id: string; productId: string; name: string; amount: number; unit: "L" | "mL" | "kg" | "g" };

/** A spot on the map besides the job's own latitude and longitude, which is marker 1. */
export type FarmTaskMarker = { id: string; latitude: number; longitude: number };

export const farmTasks = pgTable("farm_tasks", {
  id: text("id").primaryKey(),
  /** The main category, such as Orchards. */
  group: text("group").notNull().default("Farm management"),
  /** The type of work within the main category, such as Pruning; "" when not known. */
  workType: text("work_type").notNull().default(""),
  task: text("task").notNull(),
  done: boolean("done").notNull().default(false),
  urgency: text("urgency").notNull().default("Medium"),
  month: text("month").notNull().default(""),
  location: text("location").notNull().default(""),
  latitude: text("latitude"),
  longitude: text("longitude"),
  locationCapturedAt: text("location_captured_at").notNull().default(""),
  atlasLink: text("atlas_link").notNull().default(""),
  notes: text("notes").notNull().default(""),
  link: text("link").notNull().default(""),
  subtasks: jsonb("subtasks").$type<FarmTaskSubtask[]>().notNull().default([]),
  attachmentIds: jsonb("attachment_ids").$type<string[]>().notNull().default([]),
  source: text("source").notNull().default("Manual"),
  calendarEventId: text("calendar_event_id").notNull().default(""),
  calendarRecurringEventId: text("calendar_recurring_event_id").notNull().default(""),
  calendarStart: text("calendar_start").notNull().default(""),
  scheduledDates: jsonb("scheduled_dates").$type<string[]>().notNull().default([]),
  calendarUpdated: text("calendar_updated").notNull().default(""),
  assigneeId: text("assignee_id").notNull().default(""),
  assigneeName: text("assignee_name").notNull().default(""),
  assigneeIds: jsonb("assignee_ids").$type<string[]>().notNull().default([]),
  assigneeNames: jsonb("assignee_names").$type<string[]>().notNull().default([]),
  recurrence: text("recurrence").notNull().default("none"),
  repeatWeekly: boolean("repeat_weekly").notNull().default(false),
  reviewStatus: text("review_status").notNull().default("approved"),
  submittedById: text("submitted_by_id").notNull().default(""),
  submittedByName: text("submitted_by_name").notNull().default(""),
  reviewNote: text("review_note").notNull().default(""),
  reviewedAt: text("reviewed_at").notNull().default(""),
  /** Last Auckland date the job may be done on; "" means no deadline. */
  doBy: text("do_by").notNull().default(""),
  /** Hours per person per day, as a decimal string like latitude; null when unknown. */
  estimatedHours: text("estimated_hours"),
  /** Spray windows and bookings: workers cannot move these. */
  fixedDate: boolean("fixed_date").notNull().default(false),
  /** "", "dry", "calm" or "evening". */
  weatherNeed: text("weather_need").notNull().default(""),
  /** Position of the job on each of its days, keyed by Auckland date. Shared by the team. */
  /** Places from the farm places list, in the order picked. */
  placeIds: jsonb("place_ids").$type<string[]>().notNull().default([]),
  /** Reasons and open questions behind the job. Only managers get these. */
  managerNotes: text("manager_notes").notNull().default(""),
  /** More markers on the map: numbers 2 and up. */
  markers: jsonb("markers").$type<FarmTaskMarker[]>().notNull().default([]),
  /** Spray mix per 100 L, in mixing order. Empty for jobs that are not sprays. */
  mix: jsonb("mix").$type<FarmTaskMixItem[]>().notNull().default([]),
  /** The saved mix this job's mix came from, or empty. */
  mixId: text("mix_id").notNull().default(""),
  dayOrder: jsonb("day_order").$type<Record<string, number>>().notNull().default({}),
  /** Why the job was skipped as no longer needed; "" when it was not skipped. */
  skippedReason: text("skipped_reason").notNull().default(""),
  skippedById: text("skipped_by_id").notNull().default(""),
  skippedByName: text("skipped_by_name").notNull().default(""),
  /** When Harnold saw the skip in Needs you; null until then. */
  skipCheckedAt: timestamp("skip_checked_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("farm_tasks_scheduled_dates_idx").using("gin", table.scheduledDates),
  index("farm_tasks_source_idx").on(table.source),
  uniqueIndex("farm_tasks_calendar_identity_idx").on(table.calendarEventId).where(sql`${table.calendarEventId} <> ''`),
]);

export const farmTaskCompletionEvents = pgTable("farm_task_completion_events", {
  eventId: text("event_id").primaryKey(),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull(),
  scheduledDate: text("scheduled_date").notNull().default(""),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
  completedById: text("completed_by_id").notNull().default(""),
  completedByName: text("completed_by_name").notNull().default(""),
  group: text("group").notNull().default(""),
  location: text("location").notNull().default(""),
  source: text("source").notNull().default("Manual"),
  recurrence: text("recurrence").notNull().default("none"),
  assigneeIds: jsonb("assignee_ids").$type<string[]>().notNull().default([]),
  assigneeNames: jsonb("assignee_names").$type<string[]>().notNull().default([]),
  /** "done", or "skipped" when the job was no longer needed. */
  outcome: text("outcome").notNull().default("done"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_task_completion_task_idx").on(table.taskId)]);

export const farmTaskMutationReceipts = pgTable("farm_task_mutation_receipts", {
  operationId: text("operation_id").notNull(),
  memberId: text("member_id").notNull(),
  operationKind: text("operation_kind").notNull(),
  taskId: text("task_id").notNull(),
  response: jsonb("response").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("farm_task_mutation_receipt_key").on(table.operationId, table.memberId, table.operationKind, table.taskId)]);

export const farmTaskSheetOutbox = pgTable("farm_task_sheet_outbox", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull(),
  operation: text("operation").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error").notNull().default(""),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  leaseOwner: text("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
}, (table) => [
  index("farm_task_sheet_outbox_status_idx").on(table.status, table.nextAttemptAt),
  index("farm_task_sheet_outbox_task_order_idx").on(table.taskId, table.createdAt, table.id),
]);

/** A worker's change of a job's days, kept until Harnold has seen it or moved it back. */
export const farmTaskMoves = pgTable("farm_task_moves", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull(),
  movedById: text("moved_by_id").notNull(),
  movedByName: text("moved_by_name").notNull(),
  fromDates: jsonb("from_dates").$type<string[]>().notNull(),
  toDates: jsonb("to_dates").$type<string[]>().notNull(),
  /** "move", or "partly" when the job was partly done and carries on. */
  kind: text("kind").notNull().default("move"),
  /** What's left, for a partly done job. */
  note: text("note").notNull().default(""),
  /** The day the partly done work was for. */
  workedDay: text("worked_day").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  seenAt: timestamp("seen_at", { withTimezone: true }),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
}, (table) => [index("farm_task_moves_task_idx").on(table.taskId)]);

export const farmTaskStorageState = pgTable("farm_task_storage_state", {
  key: text("key").primaryKey(),
  version: text("version").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export type FarmTask = typeof farmTasks.$inferSelect;
export type FarmTaskCompletionEvent = typeof farmTaskCompletionEvents.$inferSelect;
/** "I'm on it": the one job each person is working on now. Phase 3 clocks hours against it. */
export const farmTaskPins = pgTable("farm_task_pins", {
  memberId: text("member_id").primaryKey(),
  memberName: text("member_name").notNull().default(""),
  taskId: text("task_id").notNull(),
  pinnedAt: timestamp("pinned_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_task_pins_task_idx").on(table.taskId)]);

/** A note a person left on a job. It never changes Harnold's own instructions. */
export const farmTaskNotes = pgTable("farm_task_notes", {
  /** Made on the phone, so a note sent twice is saved once. */
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  text: text("text").notNull(),
  /** When it was written, which can be before the phone had signal. */
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** When Harnold saw it in Needs you. */
  seenAt: timestamp("seen_at", { withTimezone: true }),
}, (table) => [index("farm_task_notes_task_idx").on(table.taskId)]);

/** Hours one person worked on one job on one day. Each person records their own. */
export const farmWorkEntries = pgTable("farm_work_entries", {
  /** memberId|taskId|workDate, so a second save for the same day replaces the first. */
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull().default(""),
  /** Auckland date the work was done. */
  workDate: text("work_date").notNull(),
  minutes: integer("minutes").notNull(),
  note: text("note").notNull().default(""),
  /** What kind of work, such as Mowing or General admin. */
  activity: text("activity").notNull().default(""),
  /** Work type for hours not on a job (task ids starting "other-"); job hours use the job's group. */
  category: text("category").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedById: text("updated_by_id").notNull().default(""),
  updatedByName: text("updated_by_name").notNull().default(""),
}, (table) => [
  index("farm_work_entries_task_idx").on(table.taskId),
  index("farm_work_entries_member_date_idx").on(table.memberId, table.workDate),
]);

export type FarmWorkEntry = typeof farmWorkEntries.$inferSelect;

/** Every add, change and removal of hours, with who did it and when. Kept for the records. */
export const farmWorkEntryEvents = pgTable("farm_work_entry_events", {
  id: text("id").primaryKey(),
  entryId: text("entry_id").notNull(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull().default(""),
  workDate: text("work_date").notNull(),
  /** added, changed or removed */
  action: text("action").notNull(),
  oldMinutes: integer("old_minutes"),
  newMinutes: integer("new_minutes"),
  byId: text("by_id").notNull().default(""),
  byName: text("by_name").notNull().default(""),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("farm_work_entry_events_member_date_idx").on(table.memberId, table.workDate),
  index("farm_work_entry_events_at_idx").on(table.at),
]);

export type FarmWorkEntryEvent = typeof farmWorkEntryEvents.$inferSelect;

/** A person's check of one day: when they submitted their hours, and when they were reminded. */
export const farmWorkDays = pgTable("farm_work_days", {
  /** memberId|workDate */
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  /** Auckland date. */
  workDate: text("work_date").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  /** The day's total when it was submitted; 0 means "I didn't work". */
  submittedMinutes: integer("submitted_minutes"),
  /** When the evening reminder went out. */
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  /** When the morning's jobs went out. */
  morningAt: timestamp("morning_at", { withTimezone: true }),
}, (table) => [
  index("farm_work_days_date_idx").on(table.workDate),
]);

export type FarmWorkDay = typeof farmWorkDays.$inferSelect;

/** When a person started and finished a day, and their unpaid break. Kept for the records. */
export const farmClockDays = pgTable("farm_clock_days", {
  /** memberId|workDate */
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  /** Auckland date. */
  workDate: text("work_date").notNull(),
  /** Farm time, such as "08:02". */
  startTime: text("start_time").notNull(),
  /** Null while still at work. */
  finishTime: text("finish_time"),
  breakMinutes: integer("break_minutes").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedById: text("updated_by_id").notNull().default(""),
  updatedByName: text("updated_by_name").notNull().default(""),
}, (table) => [
  index("farm_clock_days_date_idx").on(table.workDate),
]);

/** Every change to a start, finish or break, with who made it. Blank text means there was no day, or it was taken off. */
export const farmClockEvents = pgTable("farm_clock_events", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  workDate: text("work_date").notNull(),
  oldText: text("old_text").notNull().default(""),
  newText: text("new_text").notNull().default(""),
  byId: text("by_id").notNull().default(""),
  byName: text("by_name").notNull().default(""),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_clock_events_date_idx").on(table.workDate)]);

/** How long a person was on a job, from "I'm on it" to the next job, Done or clocking out. */
export const farmJobTimes = pgTable("farm_job_times", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  taskId: text("task_id").notNull(),
  taskTitle: text("task_title").notNull().default(""),
  /** Auckland date it started. */
  workDate: text("work_date").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
}, (table) => [
  index("farm_job_times_member_date_idx").on(table.memberId, table.workDate),
  index("farm_job_times_task_idx").on(table.taskId),
]);

/** A phone or PC that gets reminders. */
export const farmPushDevices = pgTable("farm_push_devices", {
  /** The address the browser gave; one a device. */
  endpoint: text("endpoint").primaryKey(),
  memberId: text("member_id").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_push_devices_member_idx").on(table.memberId)]);

/** The app's own key pair for reminders, made once. The private key never leaves the server. */
export const farmPushKeys = pgTable("farm_push_keys", {
  id: integer("id").primaryKey().default(1),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});

export type MonthSent = { kind: "timesheet" | "summary" | "smartly"; name: string; at: string };

/** A month of hours: when Harnold approved it (its hours are then fixed) and what was sent. */
export const farmMonths = pgTable("farm_months", {
  /** Such as "2026-12". */
  month: text("month").primaryKey(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedByName: text("approved_by_name").notNull().default(""),
  /** When the hours were last written to the budget sheet since the approval. */
  sheetWrittenAt: timestamp("sheet_written_at", { withTimezone: true }),
  sent: jsonb("sent").$type<MonthSent[]>().notNull().default([]),
  /** Held while emails go out, so two taps can't send twice. */
  sendingAt: timestamp("sending_at", { withTimezone: true }),
});

export type FarmMonth = typeof farmMonths.$inferSelect;

/** A day of leave for an employee. */
export const farmLeaveDays = pgTable("farm_leave_days", {
  /** memberId|workDate */
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  workDate: text("work_date").notNull(),
  kind: text("kind").notNull(),
  minutes: integer("minutes").notNull(),
  addedByName: text("added_by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_leave_days_date_idx").on(table.workDate)]);

export type FarmLeaveDay = typeof farmLeaveDays.$inferSelect;

/** Where the hours go. Pay rates and addresses are never kept here; they are read from the budget sheet. */
export const farmPaySettings = pgTable("farm_pay_settings", {
  id: integer("id").primaryKey(),
  budgetSheetId: text("budget_sheet_id").notNull().default(""),
  /** False while Jibble still fills the sheet: the app then only compares. */
  writesToSheet: boolean("writes_to_sheet").notNull().default(false),
  /** Payroll employee code per member. Only employees have one. */
  employeeCodes: jsonb("employee_codes").$type<Record<string, string>>().notNull().default({}),
  /** Payroll department code per main category. */
  departments: jsonb("departments").$type<Record<string, string>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FarmPaySettings = typeof farmPaySettings.$inferSelect;

/** A list the crew ticks off every week or month, such as machine checks. */
export const farmLists = pgTable("farm_lists", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** week or month */
  every: text("every").notNull(),
  items: jsonb("items").$type<Array<{ id: string; text: string; addedOn: string }>>().notNull().default([]),
  /** Who ticks it. Empty is everyone. */
  memberIds: jsonb("member_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One line done in one week or month. One tick counts for the whole crew. */
export const farmListTicks = pgTable("farm_list_ticks", {
  /** listId|itemId|period, so a line is ticked once. */
  id: text("id").primaryKey(),
  listId: text("list_id").notNull(),
  itemId: text("item_id").notNull(),
  /** The Monday of the week, or the month as 2026-12. */
  period: text("period").notNull(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull().default(""),
  tickedAt: timestamp("ticked_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("farm_list_ticks_list_period_idx").on(table.listId, table.period)]);
