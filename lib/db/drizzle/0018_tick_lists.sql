CREATE TABLE "farm_list_ticks" (
	"id" text PRIMARY KEY NOT NULL,
	"list_id" text NOT NULL,
	"item_id" text NOT NULL,
	"period" text NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"ticked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_lists" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"every" text NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "farm_list_ticks_list_period_idx" ON "farm_list_ticks" USING btree ("list_id","period");