DROP INDEX "test_shipments_reference";--> statement-breakpoint
DROP INDEX "shipments_merchant_reference";--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "order_number" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "parcel_no" smallint;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "parcel_count" smallint;--> statement-breakpoint
ALTER TABLE "tracking_links" ADD COLUMN "from_merchant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_number_shipments_number_fk" FOREIGN KEY ("order_number") REFERENCES "public"."shipments"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_order_parcel" ON "shipments" USING btree ("order_number","parcel_no") WHERE "shipments"."order_number" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "test_shipments_reference" ON "test_shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference",coalesce(("shipment" -> 'order' ->> 'parcel')::int, 1));--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_merchant_reference" ON "shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference",coalesce("parcel_no", 1));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_parcel_of_order" CHECK (num_nonnulls("shipments"."order_number", "shipments"."parcel_no", "shipments"."parcel_count") in (0, 3)
        and "shipments"."parcel_no" between 1 and "shipments"."parcel_count" and "shipments"."parcel_count" between 2 and 10);