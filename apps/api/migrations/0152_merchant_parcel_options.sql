ALTER TABLE "shipments" ADD COLUMN "channel_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "channel_name" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "fragile" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "parcel_size" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_sales_channel" FOREIGN KEY ("channel_id","merchant_id") REFERENCES "public"."merchant_sales_channels"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_parcel_size" CHECK ("shipments"."parcel_size" in ('small','medium','large'));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_channel_name" CHECK (("shipments"."channel_id" is null) = ("shipments"."channel_name" is null));--> statement-breakpoint
-- تتغيّر تعليمات المناولة المطبوعة ولو لم يتغيّر أي مبلغ أو عنوان.
create or replace trigger shipments_label_is_old before update on shipments for each row
  when (old.label_printed_at is not null and old.status = 'new'
    and (old.reference, old.recipient_name, old.governorate, old.area_id, old.address,
        old.cod_amount, old.pieces, old.allow_open, old.notes, old.description, old.fragile, old.parcel_size)
      is distinct from (new.reference, new.recipient_name, new.governorate, new.area_id, new.address,
        new.cod_amount, new.pieces, new.allow_open, new.notes, new.description, new.fragile, new.parcel_size))
  execute function forget_label();
