DROP INDEX "shipments_merchant_open_idx";--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "address_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "by_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "shipments_merchant_open_idx" ON "shipments" USING btree ("merchant_id","id") WHERE "shipments"."status" in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery');