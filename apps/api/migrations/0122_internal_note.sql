CREATE TABLE "shipment_notes" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"note" text,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipment_notes" ADD CONSTRAINT "shipment_notes_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_notes" ADD CONSTRAINT "shipment_notes_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- ─── مكتوب باليد: بين موظفي المكتب وحدهم، فلا تصل إلى التاجر أو المندوب أو الزبون من أي طريق ───
alter table shipment_notes enable row level security;
--> statement-breakpoint
create policy shipment_notes_read on shipment_notes for select using (
  (select app_can('dashboard.use')) and exists (select 1 from shipments s where s.id = shipment_id));
--> statement-breakpoint
create policy shipment_notes_add on shipment_notes for insert with check (
  updated_by = (select app_user_id()) and (select app_may(array['shipments.write', 'shipments.follow_up']))
  and exists (select 1 from shipments s where s.id = shipment_id));
--> statement-breakpoint
create policy shipment_notes_change on shipment_notes for update using (
  (select app_may(array['shipments.write', 'shipments.follow_up']))
  and exists (select 1 from shipments s where s.id = shipment_id))
  with check (updated_by = (select app_user_id()));
--> statement-breakpoint
grant select, insert, update on shipment_notes to dahab_app;
--> statement-breakpoint

-- الصورة قبل الحفظ يربطها السيرفر بعد أن يتأكد ممن رفعها، لموظفنا وللتاجر
create policy parcel_photos_link on parcel_photos for insert
  with check ((select app_scope()) = 'system');
