CREATE TABLE "farm_places" (
	"id" text PRIMARY KEY NOT NULL,
	"group" text DEFAULT 'Other' NOT NULL,
	"subgroup" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"geometry" jsonb,
	"latitude" text,
	"longitude" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"hidden_reason" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"atlas_ref" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "place_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "farm_places_atlas_ref_idx" ON "farm_places" USING btree ("atlas_ref") WHERE "farm_places"."atlas_ref" <> '';