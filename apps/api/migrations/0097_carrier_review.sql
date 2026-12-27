CREATE TABLE "carrier_days" (
	"carrier_id" integer NOT NULL,
	"day" date NOT NULL,
	"governorate" text NOT NULL,
	"finished" integer NOT NULL,
	"delivered" integer NOT NULL,
	"deliver_hours" integer NOT NULL,
	CONSTRAINT "carrier_days_carrier_id_day_governorate_pk" PRIMARY KEY("carrier_id","day","governorate")
);
--> statement-breakpoint
DROP INDEX "carrier_parcels_sending_idx";--> statement-breakpoint
ALTER TABLE "carrier_settlements" ADD COLUMN "deliveries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_settlements" ADD COLUMN "waited_hours" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_days" ADD CONSTRAINT "carrier_days_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_parcels_waiting_idx" ON "carrier_parcels" USING btree ("carrier_id","shipment_id") WHERE "carrier_parcels"."status" in ('listed', 'given');--> statement-breakpoint
CREATE INDEX "carrier_updates_early_idx" ON "carrier_updates" USING btree ("parcel_id") WHERE "carrier_updates"."status" = 'early';--> statement-breakpoint
CREATE INDEX "shipments_with_carrier_idx" ON "shipments" USING btree ("carrier_id","cod_amount") WHERE "shipments"."holder_type" = 'carrier';--> statement-breakpoint
CREATE INDEX "carrier_parcels_sending_idx" ON "carrier_parcels" USING btree ("carrier_id","next_try_at") WHERE "carrier_parcels"."next_try_at" is not null;
--> statement-breakpoint
alter table carrier_days enable row level security;
--> statement-breakpoint
create policy carrier_days_system on carrier_days for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_days_read on carrier_days for select using ((select app_is_staff()));
--> statement-breakpoint
grant select, insert, update, delete on carrier_days to dahab_app;
--> statement-breakpoint
-- ما عند كل شركة وما في قوائمها. سياسات الشحنات تقرأ أعمدة ليست في الفهرس، فتُقرأ هنا بصلاحية المالك
create function carriers_on_the_way(ids integer[]) returns table (id integer, amount numeric)
language sql stable security definer set search_path = public as $$
  select c.id,
    coalesce((select sum(s.cod_amount) from shipments s
      where s.carrier_id = c.id and s.holder_type = 'carrier'), 0)
    + coalesce((select sum(s.cod_amount) from carrier_parcels p join shipments s on s.id = p.shipment_id
      where p.carrier_id = c.id and p.status in ('listed', 'given')), 0)
  from unnest(ids) as c (id)
$$;
--> statement-breakpoint
grant execute on function carriers_on_the_way(integer[]) to dahab_app;
--> statement-breakpoint
update carrier_statuses set meaning = 'partial' where code = 'partially_delivered' and meaning = 'delivered';
