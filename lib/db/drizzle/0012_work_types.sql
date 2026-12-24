ALTER TABLE "farm_settings" ALTER COLUMN "groups" SET DEFAULT '["Farm management","Gullies & Natives","Orchards","Property & Grounds","Firewood","Projects","Others","Yurts"]'::jsonb;--> statement-breakpoint
ALTER TABLE "farm_tasks" ALTER COLUMN "group" SET DEFAULT 'Farm management';--> statement-breakpoint
ALTER TABLE "farm_settings" ADD COLUMN "work_types" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "farm_tasks" ADD COLUMN "work_type" text DEFAULT '' NOT NULL;