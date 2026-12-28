ALTER TABLE "farm_spray_blocks" ADD COLUMN "trees" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_blocks" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_blocks" ADD COLUMN "words" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_spray_blocks" ADD COLUMN "reasons" jsonb DEFAULT '[]'::jsonb NOT NULL;