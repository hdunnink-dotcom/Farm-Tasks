CREATE TABLE "farm_stock_flags" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"product_name" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'needed' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"raised_by_id" text DEFAULT '' NOT NULL,
	"raised_by_name" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'crew' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ordered_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "farm_stock_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"product_name" text DEFAULT '' NOT NULL,
	"change" numeric NOT NULL,
	"reason" text NOT NULL,
	"task_id" text DEFAULT '' NOT NULL,
	"record_id" text DEFAULT '' NOT NULL,
	"by_id" text DEFAULT '' NOT NULL,
	"by_name" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farm_spray_products" ADD COLUMN "on_hand" numeric;--> statement-breakpoint
ALTER TABLE "farm_spray_products" ADD COLUMN "low_at" numeric;--> statement-breakpoint
CREATE INDEX "farm_stock_flags_status_idx" ON "farm_stock_flags" USING btree ("status");--> statement-breakpoint
CREATE INDEX "farm_stock_moves_product_idx" ON "farm_stock_moves" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "farm_stock_moves_record_idx" ON "farm_stock_moves" USING btree ("record_id");