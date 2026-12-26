ALTER TABLE "opening_statements" ADD COLUMN "paper_photo_id" integer;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_paper_photo_id_photos_id_fk" FOREIGN KEY ("paper_photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "opening_statements_photo" ON "opening_statements" USING btree ("paper_photo_id");--> statement-breakpoint
drop policy photos_read on photos;
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or user_id = (select app_user_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
  or exists (select 1 from shipment_photos sp where sp.photo_id = photos.id)
  or exists (select 1 from opening_statements o where o.paper_photo_id = photos.id)
);
