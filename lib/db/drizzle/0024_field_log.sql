CREATE TABLE "farm_plant_marks" (
	"id" text PRIMARY KEY NOT NULL,
	"place_id" text NOT NULL,
	"kind" text NOT NULL,
	"day" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"task_id" text DEFAULT '' NOT NULL,
	"by_id" text NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_trap_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"trap_id" text NOT NULL,
	"day" text NOT NULL,
	"caught" text DEFAULT '' NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"new_bait" boolean DEFAULT false NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"by_id" text NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_traps" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"every_days" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"set_day" text NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_settings" ADD COLUMN "release_from" text DEFAULT '2026-09-01' NOT NULL;--> statement-breakpoint
CREATE INDEX "farm_plant_marks_place_idx" ON "farm_plant_marks" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "farm_trap_checks_trap_idx" ON "farm_trap_checks" USING btree ("trap_id");