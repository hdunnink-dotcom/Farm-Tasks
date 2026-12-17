CREATE TABLE "farm_work_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"task_id" text NOT NULL,
	"task_title" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"minutes" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_id" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_task_completion_events" ADD COLUMN "outcome" text DEFAULT 'done' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "skipped_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "skipped_by_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "skipped_by_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "skip_checked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "farm_work_entries_task_idx" ON "farm_work_entries" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "farm_work_entries_member_date_idx" ON "farm_work_entries" USING btree ("member_id","work_date");