DROP INDEX "shipment_uploads_age_idx";--> statement-breakpoint
ALTER TABLE "shipment_uploads" ALTER COLUMN "member_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shipment_upload_rows" ADD COLUMN "fixes" jsonb;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD COLUMN "user_name" text;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD COLUMN "branch_id" integer;--> statement-breakpoint
update shipment_uploads u set branch_id = coalesce(
  (select s.branch_id from stores s where s.id = u.store_id),
  (select m.branch_id from merchants m where m.id = u.merchant_id)
);--> statement-breakpoint
ALTER TABLE "shipment_uploads" ALTER COLUMN "branch_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD COLUMN "counts" jsonb;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipment_uploads_branch_idx" ON "shipment_uploads" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "shipment_uploads_kept_idx" ON "shipment_uploads" USING btree ("created_at") WHERE "shipment_uploads"."counts" is null;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_one_sender" CHECK (num_nonnulls("shipment_uploads"."member_id", "shipment_uploads"."user_id") = 1);--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_user_named" CHECK (("shipment_uploads"."user_id" is null) = ("shipment_uploads"."user_name" is null));--> statement-breakpoint

-- ─── ملف يرفعه موظفنا عن تاجر. السجل لمن يضيف الشحنات في الفرع، والأسطر لمن رفع فريقه الملف ───
drop policy shipment_uploads_own on shipment_uploads;
--> statement-breakpoint
create policy shipment_uploads_own on shipment_uploads for all using (
  merchant_id = (select app_merchant_id())
  and member_id is not null
  and (member_id = (select app_member_id()) or (select app_member_is_owner()))
);
--> statement-breakpoint
create policy shipment_uploads_log on shipment_uploads for select using (
  (select app_may('{shipments.write}'))
  and ((select app_sees_all()) or branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy shipment_uploads_add on shipment_uploads for insert with check (
  user_id = (select app_user_id())
  and (select app_may('{shipments.write}'))
  and ((select app_sees_all()) or branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy shipment_uploads_fix on shipment_uploads for update using (
  user_id is not null
  and (select app_may('{shipments.write}'))
  and ((select app_sees_all()) or branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
drop policy shipment_upload_rows_own on shipment_upload_rows;
--> statement-breakpoint
create policy shipment_upload_rows_own on shipment_upload_rows for all using (
  exists (
    select 1 from shipment_uploads u where u.id = upload_id
      and (u.user_id is not null or (select app_merchant_id()) is not null)
  )
);
--> statement-breakpoint
-- الأسطر وحدها تُحذف بعد أيام، والملف يبقى في السجل
grant delete on shipment_upload_rows to dahab_app;
--> statement-breakpoint
revoke delete on shipment_uploads from dahab_app;
