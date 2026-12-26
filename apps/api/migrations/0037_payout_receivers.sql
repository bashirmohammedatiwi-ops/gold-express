ALTER TABLE "payouts" ADD COLUMN "receivers" text[];--> statement-breakpoint
-- ما خرج قبل هذا العمود يُؤكَّد لمن هو مسجل الآن
UPDATE "payouts" SET "receivers" = "merchants"."payout_receivers" FROM "merchants" WHERE "merchants"."id" = "payouts"."merchant_id" AND "payouts"."status" = 'out';--> statement-breakpoint
UPDATE "payouts" SET "owner_by" = NULL WHERE "status" IN ('out', 'paid', 'rejected', 'cancelled');--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_owner_while_open" CHECK ("payouts"."owner_by" is null or "payouts"."status" in ('requested', 'reviewed', 'approved'));