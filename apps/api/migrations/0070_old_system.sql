ALTER TABLE "merchant_dues" ALTER COLUMN "shipment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "old_number" text;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "waits_for" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "old_number" text;--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_dues_old_number" ON "merchant_dues" USING btree ("old_number") WHERE "merchant_dues"."old_number" is not null and "merchant_dues"."void_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_old_number" ON "shipments" USING btree ("old_number") WHERE "shipments"."old_number" is not null and "shipments"."status" <> 'cancelled';--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_source" CHECK (("merchant_dues"."kind" = 'opening') = (num_nonnulls("merchant_dues"."old_number", "merchant_dues"."reason") = 1)
        and ("merchant_dues"."shipment_id" is not null or "merchant_dues"."kind" = 'opening'));--> statement-breakpoint
create or replace function parcel_branch(p_number text) returns text
  language sql stable security definer set search_path = public as $$
  select b.name from shipments s join branches b on b.id = s.current_branch_id
  where (s.number = p_number or (s.old_number = p_number and s.status <> 'cancelled'))
    and app_is_staff()
  limit 1
$$;
