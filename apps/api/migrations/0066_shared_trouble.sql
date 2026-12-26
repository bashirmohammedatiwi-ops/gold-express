ALTER TABLE "link_minutes" ADD COLUMN "failed_for" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_minutes" ADD COLUMN "slow_for" integer[] DEFAULT '{}' NOT NULL;