CREATE TABLE "farm_task_pins" (
	"member_id" text PRIMARY KEY NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"task_id" text NOT NULL,
	"pinned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "farm_task_pins_task_idx" ON "farm_task_pins" USING btree ("task_id");