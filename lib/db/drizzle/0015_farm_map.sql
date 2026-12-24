CREATE TABLE "farm_map" (
	"id" integer PRIMARY KEY NOT NULL,
	"layers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"atlas_link" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
