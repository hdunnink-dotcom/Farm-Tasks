CREATE TABLE "farm_spray_mixes" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "mix_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_products" ADD COLUMN "rates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_rules" ADD COLUMN "level" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_rules" ADD COLUMN "from_day" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_rules" ADD COLUMN "to_day" text DEFAULT '' NOT NULL;