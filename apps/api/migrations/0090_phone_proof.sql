ALTER TABLE "merchant_people" ADD COLUMN "phone_proven_at" timestamp with time zone;--> statement-breakpoint
-- قبل هذا كان الدخول برمز وحده، فمن لم يُعطَ كلمة مؤقتة أثبت رقمه
UPDATE "merchant_people" SET "phone_proven_at" = "created_at"
  WHERE "temporary_until" IS NULL AND "totp_confirmed_at" IS NULL;
