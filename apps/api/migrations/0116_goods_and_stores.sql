CREATE TABLE "merchant_goods" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_goods_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"name" text NOT NULL,
	"price" bigint,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_goods_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "merchant_goods_price_positive" CHECK ("merchant_goods"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "shipment_goods" (
	"shipment_id" bigint NOT NULL,
	"good_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"name" text NOT NULL,
	"count" integer NOT NULL,
	"position" smallint NOT NULL,
	CONSTRAINT "shipment_goods_shipment_id_good_id_pk" PRIMARY KEY("shipment_id","good_id"),
	CONSTRAINT "shipment_goods_count_positive" CHECK ("shipment_goods"."count" > 0)
);
--> statement-breakpoint
ALTER TABLE "merchant_goods" ADD CONSTRAINT "merchant_goods_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_goods" ADD CONSTRAINT "shipment_goods_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_goods" ADD CONSTRAINT "shipment_goods_of_merchant" FOREIGN KEY ("good_id","merchant_id") REFERENCES "public"."merchant_goods"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_goods_name" ON "merchant_goods" USING btree ("merchant_id","name");--> statement-breakpoint

-- ===== كُتب باليد =====

-- كل تاجر يرى بضاعته وحدها، ويكتبها من يكتب الطلبات
alter table merchant_goods enable row level security;--> statement-breakpoint
create policy merchant_goods_read on merchant_goods for select using (
  (select app_scope()) = 'system' or merchant_id = (select app_merchant_id())
);--> statement-breakpoint
create policy merchant_goods_add on merchant_goods for insert with check (
  merchant_id = (select app_merchant_id()) and (select app_member_creates())
);--> statement-breakpoint
create policy merchant_goods_change on merchant_goods for update using (
  merchant_id = (select app_merchant_id()) and (select app_member_creates())
);--> statement-breakpoint
grant select, insert, update on merchant_goods to dahab_app;--> statement-breakpoint

-- من يرى الشحنة يرى بضاعتها، ولا تتغير بعد أن تخرج من يد التاجر
alter table shipment_goods enable row level security;--> statement-breakpoint
create policy shipment_goods_read on shipment_goods for select using (
  exists (select 1 from shipments s where s.id = shipment_id)
);--> statement-breakpoint
create policy shipment_goods_add on shipment_goods for insert with check (
  merchant_id = (select app_merchant_id()) and (select app_member_creates())
  and exists (
    select 1 from shipments s
    where s.id = shipment_id and s.merchant_id = shipment_goods.merchant_id and s.status = 'new'
  )
);--> statement-breakpoint
create policy shipment_goods_remove on shipment_goods for delete using (
  merchant_id = (select app_merchant_id()) and (select app_member_creates())
  and exists (select 1 from shipments s where s.id = shipment_id and s.status = 'new')
);--> statement-breakpoint
grant select, insert, delete on shipment_goods to dahab_app;--> statement-breakpoint

-- صاحب الحساب يفتح متاجره بنفسه في فرعه. متجر في فرع آخر يغيّر الأجرة، فيفتحه موظفنا
create policy stores_add_own on stores for insert with check (
  merchant_id = (select app_merchant_id()) and (select app_member_is_owner())
  and branch_id = (select branch_id from merchants where id = (select app_merchant_id()))
);--> statement-breakpoint
create policy stores_change_own on stores for update using (
  merchant_id = (select app_merchant_id()) and (select app_member_is_owner())
) with check (merchant_id = (select app_merchant_id()));
