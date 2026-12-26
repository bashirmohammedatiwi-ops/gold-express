CREATE TABLE "pickup_checks" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pickup_checks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"handover_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"value" integer,
	"seal" text,
	"photo" uuid,
	"asked_by" uuid NOT NULL,
	"asked_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_open" boolean DEFAULT true NOT NULL,
	"answer" text,
	"answered_at" timestamp with time zone,
	"answered_by" uuid,
	"answered_by_member" integer,
	"answered_by_name" text,
	CONSTRAINT "pickup_checks_kind" CHECK (case "pickup_checks"."kind" when 'packing' then "pickup_checks"."photo" is not null and "pickup_checks"."value" is null
        else "pickup_checks"."value" is not null end),
	CONSTRAINT "pickup_checks_answer" CHECK (("pickup_checks"."answer" is null) = ("pickup_checks"."answered_at" is null))
);
--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_handover_id_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handovers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_photo_shipment_photos_id_fk" FOREIGN KEY ("photo") REFERENCES "public"."shipment_photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_checks" ADD CONSTRAINT "pickup_checks_answered_by_member_merchant_members_id_fk" FOREIGN KEY ("answered_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pickup_checks_open" ON "pickup_checks" USING btree ("shipment_id") WHERE "pickup_checks"."is_open";--> statement-breakpoint
CREATE INDEX "pickup_checks_shipment_idx" ON "pickup_checks" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "pickup_checks_file_idx" ON "pickup_checks" USING btree ("handover_id");--> statement-breakpoint
CREATE INDEX "pickup_checks_photo_idx" ON "pickup_checks" USING btree ("photo");--> statement-breakpoint
-- ─── من يرى الكشف يرى ما وقف خارجه. والكتابة للسيرفر بعد فحص من يجيب ───
alter table pickup_checks enable row level security;
--> statement-breakpoint
create policy pickup_checks_read on pickup_checks for select using (
  (select app_scope()) = 'system'
  or exists (select 1 from handovers h where h.id = handover_id)
);
--> statement-breakpoint
create policy pickup_checks_add on pickup_checks for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy pickup_checks_change on pickup_checks for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert on pickup_checks to dahab_app;
--> statement-breakpoint
grant update (is_open, value, seal, photo, answer, answered_at, answered_by, answered_by_member, answered_by_name)
  on pickup_checks to dahab_app;
--> statement-breakpoint
-- التاجر يرى صورة تغليفه وحدها، ولا يرى صور أبواب الزبائن
drop policy shipment_photos_read on shipment_photos;
--> statement-breakpoint
create policy shipment_photos_read on shipment_photos for select using (
  ((select app_member_id()) is null and exists (select 1 from shipments s where s.id = shipment_id))
  or exists (
    select 1 from pickup_checks c where c.photo = shipment_photos.id and c.kind = 'packing'
  )
);
