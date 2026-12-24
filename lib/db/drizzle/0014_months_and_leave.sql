CREATE TABLE "farm_leave_days" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"member_name" text DEFAULT '' NOT NULL,
	"work_date" text NOT NULL,
	"kind" text NOT NULL,
	"minutes" integer NOT NULL,
	"added_by_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farm_months" (
	"month" text PRIMARY KEY NOT NULL,
	"approved_at" timestamp with time zone,
	"approved_by_name" text DEFAULT '' NOT NULL,
	"sheet_written_at" timestamp with time zone,
	"sent" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sending_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "farm_pay_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"budget_sheet_id" text DEFAULT '' NOT NULL,
	"writes_to_sheet" boolean DEFAULT false NOT NULL,
	"employee_codes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"departments" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "farm_leave_days_date_idx" ON "farm_leave_days" USING btree ("work_date");