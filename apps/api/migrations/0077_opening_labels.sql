ALTER TABLE "opening_rows" ADD COLUMN "tracking_token" text;--> statement-breakpoint
-- ملفات رُفعت قبل هذا العمود، ولها أرقام محجوزة
UPDATE "opening_rows" SET "tracking_token" = substr(md5(random()::text) || md5(gen_random_uuid()::text), 1, 24) WHERE "number" IS NOT NULL;
