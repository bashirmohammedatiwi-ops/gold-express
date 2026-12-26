CREATE TABLE "delivery_codes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "delivery_codes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"shipment_id" bigint NOT NULL,
	"courier_id" uuid NOT NULL,
	"way" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"issued_by" uuid NOT NULL,
	"issued_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "delivery_codes_other" CHECK ("delivery_codes"."way" <> 'substitute' or "delivery_codes"."issued_by" <> "delivery_codes"."courier_id")
);
--> statement-breakpoint
CREATE TABLE "shipment_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"shipment_id" bigint NOT NULL,
	"courier_id" uuid NOT NULL,
	"photo_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "photos" ALTER COLUMN "member_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "delivery_codes" ADD CONSTRAINT "delivery_codes_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_codes" ADD CONSTRAINT "delivery_codes_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_codes" ADD CONSTRAINT "delivery_codes_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_photos" ADD CONSTRAINT "shipment_photos_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_photos" ADD CONSTRAINT "shipment_photos_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_photos" ADD CONSTRAINT "shipment_photos_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_codes_shipment_idx" ON "delivery_codes" USING btree ("shipment_id","created_at");--> statement-breakpoint
CREATE INDEX "delivery_codes_substitute_idx" ON "delivery_codes" USING btree ("used_at") WHERE "delivery_codes"."way" = 'substitute' and "delivery_codes"."used_at" is not null;--> statement-breakpoint
CREATE INDEX "shipment_photos_shipment_idx" ON "shipment_photos" USING btree ("shipment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shipment_photos_photo_idx" ON "shipment_photos" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "shipment_photos_awaited_idx" ON "shipment_photos" USING btree ("created_at") WHERE "shipment_photos"."photo_id" is null;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_user_idx" ON "photos" USING btree ("user_id","created_at") WHERE "photos"."user_id" is not null;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_one_sender" CHECK (num_nonnulls("photos"."member_id", "photos"."user_id") = 1);
--> statement-breakpoint
-- ─── إثبات التسليم لموظفينا فقط. التاجر يرى الشحنة، ولا يرى باب زبونها ولا رموزه ───
alter table delivery_codes enable row level security;
--> statement-breakpoint
create policy delivery_codes_read on delivery_codes for select using (
  (select app_member_id()) is null and exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy delivery_codes_add on delivery_codes for insert with check (
  issued_by = (select app_user_id()) and exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
-- المحاولة والاستعمال يكتبهما السيرفر بعد فحص الرمز
create policy delivery_codes_try on delivery_codes for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert on delivery_codes to dahab_app;
--> statement-breakpoint
grant update (tries, expires_at, used_at) on delivery_codes to dahab_app;
--> statement-breakpoint
alter table shipment_photos enable row level security;
--> statement-breakpoint
create policy shipment_photos_read on shipment_photos for select using (
  (select app_member_id()) is null and exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy shipment_photos_add on shipment_photos for insert with check (
  (select app_scope()) = 'system'
  or (courier_id = (select app_user_id()) and exists (select 1 from shipments s where s.id = shipment_id))
);
--> statement-breakpoint
create policy shipment_photos_arrive on shipment_photos for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert on shipment_photos to dahab_app;
--> statement-breakpoint
-- لا تتبدل صورة وصلت
grant update (photo_id) on shipment_photos to dahab_app;
--> statement-breakpoint
drop policy photos_read on photos;
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or user_id = (select app_user_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
  or exists (select 1 from shipment_photos sp where sp.photo_id = photos.id)
);
--> statement-breakpoint
drop policy photos_add_own on photos;
--> statement-breakpoint
create policy photos_add_own on photos for insert with check (
  (select app_scope()) = 'system'
  or (member_id = (select app_member_id()) and merchant_id = (select app_merchant_id()))
);
