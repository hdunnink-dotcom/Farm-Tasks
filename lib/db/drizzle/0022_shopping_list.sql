ALTER TABLE "farm_members" ADD COLUMN "shops" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_stock_flags" ADD COLUMN "amount" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_stock_flags" ADD COLUMN "shop" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_stock_flags" ADD COLUMN "needed_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_stock_flags" ADD COLUMN "task_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_stock_flags" ADD COLUMN "closed_by_name" text DEFAULT '' NOT NULL;