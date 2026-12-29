ALTER TABLE "merchants" ADD COLUMN "trust_reason" text;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "no_follow_up_reason" text;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_trusted_is_active" CHECK ("merchants"."trust_reason" is null or "merchants"."is_active");