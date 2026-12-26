CREATE TABLE "tracking_links" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"accuracy" integer,
	"placed_at" timestamp with time zone,
	"wrong_tries" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "tracking_links_place" CHECK (num_nonnulls("tracking_links"."lat", "tracking_links"."lng", "tracking_links"."accuracy", "tracking_links"."placed_at") in (0, 4))
);
--> statement-breakpoint
ALTER TABLE "shipment_changes" DROP CONSTRAINT "shipment_changes_one_asker";--> statement-breakpoint
ALTER TABLE "tracking_links" ADD CONSTRAINT "tracking_links_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tracking_links_placed_idx" ON "tracking_links" USING btree ("placed_at") WHERE "tracking_links"."placed_at" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_tracking_token" ON "shipments" USING btree ("tracking_token");--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_one_asker" CHECK (num_nonnulls("shipment_changes"."asked_by", "shipment_changes"."asked_by_member") = 1
        or ("shipment_changes"."asker" = 'customer' and num_nonnulls("shipment_changes"."asked_by", "shipment_changes"."asked_by_member") = 0));
--> statement-breakpoint
-- ─── الزبون من رابط شحنته: يقرؤها وحدها، وما سواها يقرؤه السيرفر له بعد أن يجدها ───
create function app_tracking_token() returns text language sql stable
  as $$ select case when app_scope() = 'customer'
    then nullif(current_setting('app.tracking_token', true), '') end $$;
--> statement-breakpoint
create policy shipments_read_tracked on shipments for select
  using (tracking_token = (select app_tracking_token()));
--> statement-breakpoint
alter table tracking_links enable row level security;
--> statement-breakpoint
create policy tracking_links_system on tracking_links using ((select app_scope()) = 'system')
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on tracking_links to dahab_app;
