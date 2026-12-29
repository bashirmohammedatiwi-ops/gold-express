CREATE TABLE "courier_visits" (
	"day" date NOT NULL,
	"courier_id" uuid NOT NULL,
	"branch_id" integer NOT NULL,
	"delivered" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "courier_visits_day_courier_id_branch_id_pk" PRIMARY KEY("day","courier_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "shipment_entries" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"user_id" uuid,
	"merchant_id" integer NOT NULL,
	"branch_id" integer NOT NULL
);
--> statement-breakpoint
-- يُملآن قبل قيودهما وفهارسهما: ملايين الصفوف في ثوانٍ. ما دخل من الربط قبل هذا كُتب باسم موظف
-- التاجر ولا علامة له، فيُعدّ من تطبيقه
INSERT INTO "shipment_entries" ("shipment_id", "at", "source", "user_id", "merchant_id", "branch_id")
SELECT s."id", s."created_at",
	case when s."split_from_id" is not null then 'part' when m."shipment_id" is not null then 'moved'
		when u."number" is not null then 'excel' when s."created_by_member" is not null then 'app'
		else 'staff' end,
	case when s."split_from_id" is null then e."actor_id" end, s."merchant_id", s."origin_branch_id"
FROM "shipments" s
LEFT JOIN "moved_shipments" m ON m."shipment_id" = s."id"
LEFT JOIN "shipment_upload_rows" u ON u."number" = s."number"
LEFT JOIN "shipment_events" e ON e."shipment_id" = s."id" AND e."type" = 'create';
--> statement-breakpoint
-- الفشل للمندوب الذي سجله، وما سجله غيره لآخر من خرج بها. ما سُلّم في الزيارة نفسها تسليم وحده
INSERT INTO "courier_visits" ("day", "courier_id", "branch_id", "delivered", "failed")
SELECT (e."at" at time zone 'Asia/Baghdad')::date, coalesce(c."id", s."courier_id"), e."branch_id",
	count(*) filter (where e."type" in ('deliver', 'force_deliver')),
	count(*) filter (where e."type" in ('fail_attempt', 'postpone'))
FROM "shipment_events" e
JOIN "shipments" s ON s."id" = e."shipment_id" AND s."courier_id" is not null AND s."carrier_id" is null
LEFT JOIN "users" c ON c."id" = e."actor_id" AND c."role" = 'courier'
WHERE e."branch_id" is not null AND (
	(e."type" in ('deliver', 'force_deliver') AND s."status" in ('delivered', 'partially_delivered'))
	OR (e."type" in ('fail_attempt', 'postpone')
		AND not (s."status" in ('delivered', 'partially_delivered') AND e."at" >= s."listed_at")))
GROUP BY 1, 2, 3;
--> statement-breakpoint
DROP INDEX "shipments_created_idx";--> statement-breakpoint
DROP INDEX "shipments_open_idx";--> statement-breakpoint
DROP INDEX "shipments_moved_idx";--> statement-breakpoint
ALTER TABLE "courier_visits" ADD CONSTRAINT "courier_visits_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_visits" ADD CONSTRAINT "courier_visits_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_entries" ADD CONSTRAINT "shipment_entries_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_entries" ADD CONSTRAINT "shipment_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_entries" ADD CONSTRAINT "shipment_entries_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_entries" ADD CONSTRAINT "shipment_entries_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courier_visits_courier_idx" ON "courier_visits" USING btree ("courier_id","day");--> statement-breakpoint
CREATE INDEX "shipment_entries_at_idx" ON "shipment_entries" USING btree ("at","branch_id","source","user_id","merchant_id");--> statement-breakpoint
CREATE INDEX "shipment_entries_user_idx" ON "shipment_entries" USING btree ("user_id","shipment_id") WHERE "shipment_entries"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "cash_closings_difference_idx" ON "cash_closings" USING btree ("closed_at","courier_id","branch_id") WHERE "cash_closings"."counted" <> "cash_closings"."owed" - "cash_closings"."commission";--> statement-breakpoint
CREATE INDEX "shipment_events_failed_idx" ON "shipment_events" USING btree ("actor_id","at","shipment_id") WHERE "shipment_events"."type" in ('fail_attempt', 'postpone');--> statement-breakpoint
CREATE INDEX "shipments_out_idx" ON "shipments" USING btree ("went_out_at","id","status","direction","attempt_failed_at","governorate","merchant_id","store_id","courier_id","origin_branch_id","destination_branch_id","current_branch_id","next_branch_id") WHERE "shipments"."went_out_at" is not null;--> statement-breakpoint
CREATE INDEX "shipments_courier_idx" ON "shipments" USING btree ("courier_id","id") WHERE "shipments"."courier_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_created_idx" ON "shipments" USING btree ("created_at","id","status","direction","attempt_failed_at","governorate","merchant_id","store_id","courier_id","origin_branch_id","destination_branch_id","current_branch_id","next_branch_id","recipient_phone","split_from_id");--> statement-breakpoint
CREATE INDEX "shipments_open_idx" ON "shipments" USING btree ("current_branch_id","status","status_changed_at","created_at","direction","attempt_failed_at","postponed_to","governorate","merchant_id","holder_type","holder_user_id","origin_branch_id","destination_branch_id","next_branch_id","id") WHERE "shipments"."status" in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery');--> statement-breakpoint
CREATE INDEX "shipments_moved_idx" ON "shipments" USING btree ("status_changed_at","id","status","direction","attempt_failed_at","governorate","merchant_id","store_id","courier_id","origin_branch_id","destination_branch_id","current_branch_id","next_branch_id","went_out_at");
--> statement-breakpoint

--- ─── من أدخل كل شحنة ومن أين ───
-- المصدر مكتوب في حدث الإنشاء إذا لم يُعرف ممن كتبه: ملف، أو ربط، أو نقل من القديم
create function note_shipment_entry() returns trigger language plpgsql security definer
  set search_path = public as $$
begin
  insert into shipment_entries (shipment_id, at, source, user_id, merchant_id, branch_id)
  select s.id, s.created_at,
    case when new.type = 'split' then 'part'
      else coalesce(new.details->>'source', case when new.member_id is null then 'staff' else 'app' end) end,
    case when new.type = 'create' then new.actor_id end, s.merchant_id, s.origin_branch_id
  from shipments s where s.id = new.shipment_id
  on conflict do nothing;
  return null;
end $$;
--> statement-breakpoint
create trigger shipment_events_note_creation after insert on shipment_events
  for each row when (new.type in ('create', 'split')) execute function note_shipment_entry();
--> statement-breakpoint
alter table shipment_entries enable row level security;
--> statement-breakpoint
-- من يرى الشحنة يعرف من أين دخلت، كما في خطها الزمني
create policy shipment_entries_read on shipment_entries for select using (
  (select app_may(array['shipments.read'])) and ((select app_sees_all())
    or exists (select 1 from shipments s where s.id = shipment_id)));
--> statement-breakpoint
create policy shipment_entries_write on shipment_entries for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select on shipment_entries to dahab_app;
--> statement-breakpoint

-- ما دخل من فروع السائل، للتقارير: من الفهرس وحده، ولا تُفحص كل شحنة
create view entry_facts with (security_barrier) as
  select shipment_id, at, source, user_id, merchant_id, branch_id from shipment_entries
  where (select app_may(array['shipments.read'])) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[]));
--> statement-breakpoint
grant select on entry_facts to dahab_app;
--> statement-breakpoint

--- ─── زيارات المندوبين ───
create function bump_courier_visit(
  p_at timestamptz, p_courier uuid, p_branch integer, p_delivered integer, p_failed integer
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (app_is_staff() or coalesce(app_scope() = 'system', false)) then
    raise exception 'not allowed';
  end if;
  insert into courier_visits as v (day, courier_id, branch_id, delivered, failed)
  values ((p_at at time zone 'Asia/Baghdad')::date, p_courier, p_branch, p_delivered, p_failed)
  on conflict (day, courier_id, branch_id) do update set
    delivered = v.delivered + excluded.delivered, failed = v.failed + excluded.failed;
end $$;
--> statement-breakpoint
revoke all on function bump_courier_visit from public;
--> statement-breakpoint
grant execute on function bump_courier_visit to dahab_app;
--> statement-breakpoint
alter table courier_visits enable row level security;
--> statement-breakpoint
create policy courier_visits_read on courier_visits for select using (
  (select app_may(array['couriers.supervise', 'users.read'])) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])));
--> statement-breakpoint
grant select on courier_visits to dahab_app;
--> statement-breakpoint

--- ─── الشحنة كما تُعدّ في التقارير ───
-- سياسة الشحنات تقرأ أعمدة التاجر والتتبع أيضاً، فلا يكفيها فهرس وحده ويفتح الشهر مليون شحنة.
-- هذه شروط الموظف منها حرفاً حرفاً، بلا اسم ولا مبلغ. والتاجر والزبون لا يريان منها شيئاً
create view shipment_facts with (security_barrier) as
  select id, status, direction, created_at, status_changed_at, went_out_at, attempt_failed_at,
    postponed_to, governorate, merchant_id, store_id, recipient_phone, split_from_id, courier_id,
    holder_type, holder_user_id,
    origin_branch_id, destination_branch_id, current_branch_id, next_branch_id
  from shipments
  where (select app_may(array['shipments.read'])) and ((select app_sees_all())
    or origin_branch_id = any ((select app_branch_ids())::integer[])
    or destination_branch_id = any ((select app_branch_ids())::integer[])
    or current_branch_id = any ((select app_branch_ids())::integer[])
    or next_branch_id = any ((select app_branch_ids())::integer[]));
--> statement-breakpoint
grant select on shipment_facts to dahab_app;
--> statement-breakpoint
-- لا تقرأ إلا إعدادات الاتصال وجدول الأدوار والفروع، فتقدر عدة معالجات على جمع الشهر معاً
alter function app_scope() parallel safe;
--> statement-breakpoint
alter function app_role() parallel safe;
--> statement-breakpoint
alter function app_region_id() parallel safe;
--> statement-breakpoint
alter function app_branch_id() parallel safe;
--> statement-breakpoint
alter function app_is_staff() parallel safe;
--> statement-breakpoint
alter function app_may(text[]) parallel safe;
--> statement-breakpoint
alter function app_sees_all() parallel safe;
--> statement-breakpoint
alter function app_branch_ids() parallel safe;
--> statement-breakpoint
select keep_fresh('store_entries'), keep_fresh('shipment_entries'), keep_fresh('courier_visits');
