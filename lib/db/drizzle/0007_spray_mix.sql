CREATE TABLE "farm_spray_blocks" (
	"place_id" text PRIMARY KEY NOT NULL,
	"crop" text DEFAULT '' NOT NULL,
	"area_ha" numeric,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_spray_products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"unit" text DEFAULT 'L' NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"approval_note" text DEFAULT '' NOT NULL,
	"copper_fraction" numeric,
	"hidden" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_spray_records" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"task_title" text DEFAULT '' NOT NULL,
	"date" text NOT NULL,
	"operator_id" text NOT NULL,
	"operator_name" text DEFAULT '' NOT NULL,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"products" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tank_litres" numeric NOT NULL,
	"tanks" numeric NOT NULL,
	"weather" text DEFAULT '' NOT NULL,
	"equipment" text DEFAULT '' NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checked_with_harnold" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"target" text DEFAULT '' NOT NULL,
	"justification" text DEFAULT '' NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_spray_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"tags_a" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags_b" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"days" integer DEFAULT 0 NOT NULL,
	"places" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"both_ways" boolean DEFAULT false NOT NULL,
	"message" text NOT NULL,
	"on" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "mix" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "farm_spray_records_task_idx" ON "farm_spray_records" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "farm_spray_records_status_idx" ON "farm_spray_records" USING btree ("status");