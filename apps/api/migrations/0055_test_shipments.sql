CREATE TABLE "test_shipments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_shipments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"number" text NOT NULL,
	"reference" text NOT NULL,
	"shipment" jsonb NOT NULL,
	"timeline" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_shipments_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "test_shipments" ADD CONSTRAINT "test_shipments_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_shipments" ADD CONSTRAINT "test_shipments_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_shipments_reference" ON "test_shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference");--> statement-breakpoint
CREATE INDEX "test_shipments_at_idx" ON "test_shipments" USING btree ("created_at");--> statement-breakpoint

-- ─── الشحنات التجريبية: لصاحبها وحده، ولا يراها موظف عندنا ولا يحتاجها ───
alter table test_shipments enable row level security;
--> statement-breakpoint
create policy test_shipments_system on test_shipments for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy test_shipments_own on test_shipments for all using (
  merchant_id = (select app_merchant_id())
  and ((select app_member_sees_all()) or store_id = any((select app_member_store_ids())::integer[]))
);
--> statement-breakpoint
grant select, insert, update, delete on test_shipments to dahab_app;
