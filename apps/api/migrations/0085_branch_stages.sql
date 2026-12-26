ALTER TABLE "branches" ADD COLUMN "stage" text DEFAULT 'working' NOT NULL;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "paused_reason" text;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "is_open" boolean GENERATED ALWAYS AS (is_active and paused_reason is null and stage <> 'not_started') STORED NOT NULL;--> statement-breakpoint
update branches set stage = 'handover' where is_handover_only;--> statement-breakpoint
ALTER TABLE "branches" DROP COLUMN "is_handover_only";--> statement-breakpoint
-- من يختار منطقة لا يرى فرعها، ويكفيه أنها تستقبل شحنات جديدة
create or replace view branch_directory as select id, code, name, is_active, is_open from branches;
