CREATE TABLE "farm_clock_days" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"start_time" text NOT NULL,
	"finish_time" text,
	"break_minutes" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_id" text DEFAULT '' NOT NULL,
	"updated_by_name" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_clock_events" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"old_text" text DEFAULT '' NOT NULL,
	"new_text" text DEFAULT '' NOT NULL,
	"by_id" text DEFAULT '' NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_job_times" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"task_id" text NOT NULL,
	"task_title" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "farm_push_devices" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_push_keys" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"public_key" text NOT NULL,
	"private_key" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_settings" ADD COLUMN "morning_reminder_at" text DEFAULT '07:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_work_days" ADD COLUMN "morning_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "farm_clock_days_date_idx" ON "farm_clock_days" USING btree ("work_date");--> statement-breakpoint
CREATE INDEX "farm_clock_events_date_idx" ON "farm_clock_events" USING btree ("work_date");--> statement-breakpoint
CREATE INDEX "farm_job_times_member_date_idx" ON "farm_job_times" USING btree ("member_id","work_date");--> statement-breakpoint
CREATE INDEX "farm_job_times_task_idx" ON "farm_job_times" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "farm_push_devices_member_idx" ON "farm_push_devices" USING btree ("member_id");