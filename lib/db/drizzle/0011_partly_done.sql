ALTER TABLE "farm_members" ADD COLUMN "work_days" jsonb DEFAULT '[2,3,4]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_members" ADD COLUMN "odd_jobs" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_task_moves" ADD COLUMN "kind" text DEFAULT 'move' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_task_moves" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_task_moves" ADD COLUMN "worked_day" text DEFAULT '' NOT NULL;