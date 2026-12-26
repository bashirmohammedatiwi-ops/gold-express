DROP INDEX "phone_clashes_phone_side";--> statement-breakpoint
ALTER TABLE "merchant_members" ADD COLUMN "stopped_by" integer;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "merchant_members_stopped_by_merchant_members_id_fk" FOREIGN KEY ("stopped_by") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_clashes" ADD CONSTRAINT "phone_clashes_asker" UNIQUE NULLS NOT DISTINCT("phone","side","merchant_id");