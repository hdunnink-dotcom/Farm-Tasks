CREATE TABLE "farm_task_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"task_title" text NOT NULL,
	"moved_by_id" text NOT NULL,
	"moved_by_name" text NOT NULL,
	"from_dates" jsonb NOT NULL,
	"to_dates" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "do_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "estimated_hours" text;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "fixed_date" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "weather_need" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "farm_task_moves_task_idx" ON "farm_task_moves" USING btree ("task_id");