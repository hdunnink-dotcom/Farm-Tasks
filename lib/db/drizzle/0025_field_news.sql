CREATE TABLE "farm_field_news" (
	"id" text PRIMARY KEY NOT NULL,
	"what" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "farm_traps" ADD COLUMN "by_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_traps" ADD COLUMN "by_name" text DEFAULT '' NOT NULL;