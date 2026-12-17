CREATE TABLE "farm_work_entry_events" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_id" text NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"task_id" text NOT NULL,
	"task_title" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"action" text NOT NULL,
	"old_minutes" integer,
	"new_minutes" integer,
	"by_id" text DEFAULT '' NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_work_entries" ADD COLUMN "updated_by_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "farm_work_entry_events_member_date_idx" ON "farm_work_entry_events" USING btree ("member_id","work_date");--> statement-breakpoint
CREATE INDEX "farm_work_entry_events_at_idx" ON "farm_work_entry_events" USING btree ("at");