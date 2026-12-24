CREATE TABLE "farm_work_days" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"submitted_at" timestamp with time zone,
	"submitted_minutes" integer,
	"reminded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "farm_work_days_date_idx" ON "farm_work_days" USING btree ("work_date");