CREATE TABLE "parcel_photos" (
	"photo_id" integer PRIMARY KEY NOT NULL,
	"shipment_id" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parcel_photos" ADD CONSTRAINT "parcel_photos_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcel_photos" ADD CONSTRAINT "parcel_photos_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parcel_photos_shipment_idx" ON "parcel_photos" USING btree ("shipment_id");
--> statement-breakpoint
alter table parcel_photos enable row level security;
--> statement-breakpoint
create policy parcel_photos_read on parcel_photos for select using (
  exists (select 1 from shipments s where s.id = shipment_id));
--> statement-breakpoint
-- في دالة: سياسة الصور تقرأ هذا الجدول، فلا تُسأل من سياسته
create function app_member_took(p_photo integer) returns boolean language sql stable as $$
  select exists (select 1 from photos p where p.id = p_photo and p.member_id = app_member_id())
$$;
--> statement-breakpoint
create policy parcel_photos_add on parcel_photos for insert with check (
  app_member_took(photo_id)
  and exists (select 1 from shipments s where s.id = shipment_id and s.status = 'new'));
--> statement-breakpoint
-- دليل على ما سُلّم لنا، فلا يتبدل
grant select, insert on parcel_photos to dahab_app;
--> statement-breakpoint
drop policy photos_read on photos;
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or user_id = (select app_user_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
  or exists (select 1 from shipment_photos sp where sp.photo_id = photos.id)
  or exists (select 1 from parcel_photos pp where pp.photo_id = photos.id)
  or exists (select 1 from opening_papers o where o.photo_id = photos.id)
);
