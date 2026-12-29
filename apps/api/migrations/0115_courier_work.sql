CREATE TABLE "courier_manifests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "courier_manifests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"courier_id" uuid NOT NULL,
	"courier_name" text NOT NULL,
	"day" date NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "manifest_items" (
	"manifest_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ending" text,
	"ended_at" timestamp with time zone,
	CONSTRAINT "manifest_items_manifest_id_shipment_id_pk" PRIMARY KEY("manifest_id","shipment_id"),
	CONSTRAINT "manifest_items_ended" CHECK (("manifest_items"."ending" is null) = ("manifest_items"."ended_at" is null))
);
--> statement-breakpoint
ALTER TABLE "courier_areas" ADD COLUMN "priority" integer;--> statement-breakpoint
ALTER TABLE "courier_manifests" ADD CONSTRAINT "courier_manifests_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_manifests" ADD CONSTRAINT "courier_manifests_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifest_items" ADD CONSTRAINT "manifest_items_manifest_id_courier_manifests_id_fk" FOREIGN KEY ("manifest_id") REFERENCES "public"."courier_manifests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifest_items" ADD CONSTRAINT "manifest_items_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courier_manifests_branch_idx" ON "courier_manifests" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "courier_manifests_courier_idx" ON "courier_manifests" USING btree ("courier_id","id");--> statement-breakpoint
CREATE INDEX "courier_manifests_day_idx" ON "courier_manifests" USING btree ("day","id");--> statement-breakpoint
CREATE UNIQUE INDEX "courier_manifests_one_open" ON "courier_manifests" USING btree ("courier_id") WHERE "courier_manifests"."left_at" is null;--> statement-breakpoint
CREATE INDEX "manifest_items_shipment_idx" ON "manifest_items" USING btree ("shipment_id","manifest_id");--> statement-breakpoint
CREATE UNIQUE INDEX "courier_areas_priority" ON "courier_areas" USING btree ("area_id","priority") WHERE "courier_areas"."priority" > 0;--> statement-breakpoint
CREATE INDEX "shipments_with_courier_idx" ON "shipments" USING btree ("went_out_at") WHERE "shipments"."status" = 'out_for_delivery' and "shipments"."holder_type" = 'courier';--> statement-breakpoint
ALTER TABLE "courier_areas" ADD CONSTRAINT "courier_areas_priority_positive" CHECK ("courier_areas"."priority" > 0);--> statement-breakpoint

-- ─── مكتوب باليد: من يقرأ كشوف التوزيع. تُكتب مع حركة الشحنة وحدها ───
alter table courier_manifests enable row level security;
--> statement-breakpoint
create policy courier_manifests_read on courier_manifests for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
create policy courier_manifests_add on courier_manifests for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy courier_manifests_change on courier_manifests for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table manifest_items enable row level security;
--> statement-breakpoint
create policy manifest_items_read on manifest_items for select
  using (exists (select 1 from courier_manifests m where m.id = manifest_id));
--> statement-breakpoint
create policy manifest_items_add on manifest_items for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy manifest_items_change on manifest_items for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
-- ما خرج من القائمة قبل أن يغادر بها المندوب لم يخرج به
create policy manifest_items_undo on manifest_items for delete
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on courier_manifests, manifest_items to dahab_app;
--> statement-breakpoint
grant delete on manifest_items to dahab_app;
--> statement-breakpoint

-- ما مع المندوبين لحظة التحديث: كشف لكل واحد، فلا يبقى معهم شيء بلا كشف
with held as (
  select s.id, s.holder_user_id, s.holder_name, s.current_branch_id,
    coalesce(s.went_out_at, s.status_changed_at) as out_at
  from shipments s
  where s.status = 'out_for_delivery' and s.holder_type = 'courier' and s.split_from_id is null
), made as (
  insert into courier_manifests (branch_id, courier_id, courier_name, day, opened_at, left_at)
  select min(current_branch_id), holder_user_id, coalesce(max(holder_name), 'مندوب'),
    (max(out_at) at time zone 'Asia/Baghdad')::date, max(out_at), now()
  from held group by holder_user_id
  returning id, courier_id
)
insert into manifest_items (manifest_id, shipment_id, added_at)
select made.id, held.id, held.out_at from made join held on held.holder_user_id = made.courier_id;
