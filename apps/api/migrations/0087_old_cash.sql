ALTER TABLE "accounts" DROP CONSTRAINT "accounts_box_not_negative";--> statement-breakpoint
ALTER TABLE "openings" DROP CONSTRAINT "openings_steps";--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "stage_before" text;--> statement-breakpoint
-- كل ما نُقل قبل هذا كان فرعه «يستلم ويسلّم فقط»
UPDATE "openings" SET "stage_before" = 'handover' WHERE "approved_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_box_not_negative" CHECK ("accounts"."kind" not in ('cash_box', 'old_cash') or "accounts"."balance" >= 0);--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_steps" CHECK (("openings"."status" <> 'signed' or "openings"."signed_at" is not null)
        and ("openings"."status" not in ('draft', 'signed') or "openings"."approved_at" is null)
        and ("openings"."approved_at" is null) = ("openings"."balance" is null)
        and ("openings"."approved_at" is null) = ("openings"."stage_before" is null)
        and ("openings"."status" = 'cancelled') = ("openings"."cancelled_at" is not null));