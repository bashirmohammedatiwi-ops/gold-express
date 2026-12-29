CREATE TABLE "test_stores" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_stores_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 900000001 CACHE 1),
	"merchant_id" integer NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "test_shipments" DROP CONSTRAINT "test_shipments_store_id_stores_id_fk";
--> statement-breakpoint
DROP INDEX "test_shipments_reference";--> statement-breakpoint
DROP INDEX "shipments_merchant_reference";--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "order_number" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "parcel_no" smallint;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "parcel_count" smallint;--> statement-breakpoint
ALTER TABLE "tracking_links" ADD COLUMN "from_merchant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "test_stores" ADD CONSTRAINT "test_stores_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_stores_name" ON "test_stores" USING btree ("merchant_id","name");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_number_shipments_number_fk" FOREIGN KEY ("order_number") REFERENCES "public"."shipments"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_order_parcel" ON "shipments" USING btree ("order_number","parcel_no") WHERE "shipments"."order_number" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "test_shipments_reference" ON "test_shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference",coalesce(("shipment" -> 'order' ->> 'parcel')::int, 1));--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_merchant_reference" ON "shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference",coalesce("parcel_no", 1));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_parcel_of_order" CHECK (num_nonnulls("shipments"."order_number", "shipments"."parcel_no", "shipments"."parcel_count") in (0, 3)
        and "shipments"."parcel_no" between 1 and "shipments"."parcel_count" and "shipments"."parcel_count" between 2 and 10);
--> statement-breakpoint

-- ─── ما كُتب باليد ───
-- متاجر التجربة لصاحبها وحده، كشحناته التجريبية. ومفتاح لمتاجر بعينها لا يضيف ولا يرى ما أضيف
alter table test_stores enable row level security;
--> statement-breakpoint
create policy test_stores_system on test_stores for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy test_stores_own on test_stores for all using (
  merchant_id = (select app_merchant_id()) and (select app_member_sees_all())
);
--> statement-breakpoint
grant select, insert, delete on test_stores to dahab_app;
--> statement-breakpoint

-- نظام التاجر أو منصته يفتح متجراً: مفتاح حقيقي ينشئ الشحنات للحساب كله. صاحب الحساب له سياسته
create function app_member_is_store_key() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from merchant_keys k join merchant_members m on m.id = k.member_id
    where k.member_id = app_member_id() and k.mode = 'live' and k.paused_at is null
      and m.job = 'store_manager' and m.all_stores and m.stopped_at is null)
$$;
--> statement-breakpoint
create policy stores_add_by_key on stores for insert with check (
  merchant_id = (select app_merchant_id()) and (select app_member_is_store_key())
  and branch_id = (select branch_id from merchants where id = (select app_merchant_id()))
);
