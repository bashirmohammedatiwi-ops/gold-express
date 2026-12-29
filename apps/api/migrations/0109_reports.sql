CREATE TABLE "ledger_days" (
	"day" date NOT NULL,
	"account_id" integer NOT NULL,
	"amount" bigint NOT NULL,
	CONSTRAINT "ledger_days_day_account_id_pk" PRIMARY KEY("day","account_id")
);
--> statement-breakpoint
CREATE TABLE "profit_lines" (
	"entry_id" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"position" smallint NOT NULL,
	"account_id" integer NOT NULL,
	"shipment_id" bigint,
	"merchant_id" integer,
	"governorate" text,
	"amount" bigint NOT NULL,
	CONSTRAINT "profit_lines_entry_id_at_position_pk" PRIMARY KEY("entry_id","at","position")
) partition by range ("at");
--> statement-breakpoint
DROP INDEX "shipments_delivered_at_idx";--> statement-breakpoint
DROP INDEX "shipments_created_idx";--> statement-breakpoint
DROP INDEX "shipments_open_idx";--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "source" text DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "picked_by" uuid;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "stored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ledger_days" ADD CONSTRAINT "ledger_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_lines" ADD CONSTRAINT "profit_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profit_lines_at_idx" ON "profit_lines" USING btree ("at");--> statement-breakpoint
CREATE INDEX "profit_lines_merchant_idx" ON "profit_lines" USING btree ("merchant_id","at");--> statement-breakpoint
CREATE INDEX "profit_lines_account_idx" ON "profit_lines" USING btree ("account_id","at");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_picked_by_users_id_fk" FOREIGN KEY ("picked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- ===== من هنا بخط اليد =====
-- ما مضى يُعرف من أحداثه. ملفات Excel الأقدم من أيام حُذفت، فتبقى شحناتها باسم التطبيق
update shipments s set
  stored_at = e.stored_at, picked_by = e.picked_by, created_by = e.created_by,
  source = case
    when s.split_from_id is not null then 'part' when s.old_number is not null then 'old'
    when s.created_by_member is null then 'staff'
    when exists (select 1 from merchant_keys k where k.member_id = s.created_by_member) then 'link'
    when exists (select 1 from shipment_upload_rows r where r.number = s.number) then 'excel'
    else 'app' end
from (
  select shipment_id,
    min(at) filter (where status = 'at_warehouse') as stored_at,
    (array_agg(actor_id order by at) filter (where type = 'pick_up'))[1] as picked_by,
    (array_agg(actor_id) filter (where type = 'create'))[1] as created_by
  from shipment_events
  where type in ('create', 'split', 'pick_up') or status = 'at_warehouse'
  group by shipment_id
) e
where e.shipment_id = s.id;
--> statement-breakpoint
CREATE INDEX "shipments_stored_at_idx" ON "shipments" USING btree ("stored_at") WHERE "shipments"."stored_at" is not null;
--> statement-breakpoint
CREATE INDEX "shipments_went_out_idx" ON "shipments" USING btree ("went_out_at") WHERE "shipments"."went_out_at" is not null;
--> statement-breakpoint
CREATE INDEX "shipments_ended_idx" ON "shipments" USING btree ("status_changed_at","status","governorate","merchant_id","store_id","courier_id","failure_reason","attempts","attempt_failed_at","origin_branch_id","destination_branch_id","current_branch_id","next_branch_id","went_out_at","created_at","picked_by") WHERE "shipments"."status" in ('delivered', 'partially_delivered', 'returned');
--> statement-breakpoint
CREATE INDEX "shipments_created_idx" ON "shipments" USING btree ("created_at","id","status","governorate","merchant_id","store_id","courier_id","failure_reason","attempts","attempt_failed_at","origin_branch_id","destination_branch_id","current_branch_id","next_branch_id","stored_at","source","created_by","created_by_member","picked_by");
--> statement-breakpoint
CREATE INDEX "shipments_open_idx" ON "shipments" USING btree ("current_branch_id","status","status_changed_at","direction","went_out_at","holder_type","holder_user_id","postponed_to","origin_branch_id","destination_branch_id","next_branch_id") WHERE "shipments"."status" in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery');
--> statement-breakpoint
-- يكتبهما كل طريق يغير الحالة، ولو نسيهما كاتبه
create function mark_first_steps() returns trigger language plpgsql as $$
begin
  if new.status = 'at_warehouse' and new.stored_at is null then
    new.stored_at := new.status_changed_at;
  end if;
  if new.status = 'picked_up' and new.picked_by is null then
    new.picked_by := new.holder_user_id;
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger shipments_first_steps before insert or update of status on shipments
  for each row execute function mark_first_steps();
--> statement-breakpoint
-- أعمدة التقارير وحدها، بلا اسم ولا هاتف. سياسة الجدول تقرأ أعمدة ليست في الفهارس فيُقرأ الجدول كله،
-- وهذه تطبق نطاق الموظف نفسه وتُجمع من الفهرس. من يغير shipments_read يغيرها معها
create view shipment_facts with (security_barrier) as
  select id, status, direction, created_at, status_changed_at, stored_at, went_out_at, postponed_to,
    governorate, merchant_id, store_id, courier_id, picked_by, created_by, created_by_member, source,
    failure_reason, attempts, attempt_failed_at, holder_type, holder_user_id,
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
create table profit_lines_other partition of profit_lines default;
--> statement-breakpoint
alter table profit_lines_other enable row level security;
--> statement-breakpoint
create or replace function partitioned_logs() returns text[] language sql immutable as $$
  select array['audit_log', 'shipment_events', 'ledger_entries', 'ledger_lines', 'profit_lines'] $$;
--> statement-breakpoint
-- شهر لكل شهر في الدفتر. ما بعدها يفتحه عامل السيرفر مع بقية السجلات
do $$
declare
  part text;
  starts date;
begin
  for part in select inhrelid::regclass::text from pg_inherits
    where inhparent = 'ledger_lines'::regclass and inhrelid <> 'ledger_lines_other'::regclass
  loop
    starts := to_date(right(part, 7), 'YYYY_MM');
    execute format('create table %I partition of profit_lines for values from (%L) to (%L)',
      'profit_lines_' || right(part, 7), starts::text || ' 00:00+00',
      (starts + interval '1 month')::date::text || ' 00:00+00');
    execute format('alter table %I enable row level security', 'profit_lines_' || right(part, 7));
    perform keep_fresh(('profit_lines_' || right(part, 7))::regclass);
  end loop;
end $$;
--> statement-breakpoint
create function is_profit(p_kind text) returns boolean language sql immutable as $$
  select p_kind in ('fee_revenue', 'compensation_recovery', 'commission_expense', 'carrier_expense',
    'compensation_expense', 'difference_expense', 'bad_debt_expense', 'operating_expense') $$;
--> statement-breakpoint
-- يعمل مع كل كتابة في الدفتر. حساباته مقفلة قبله في post_entry، فلا ينتظر قيدان أحدهما الآخر
create function sum_ledger_lines() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into ledger_days as d (day, account_id, amount)
  select (at at time zone 'Asia/Baghdad')::date, account_id, sum(amount) from added
  group by 1, 2 order by 2, 1
  on conflict (day, account_id) do update set amount = d.amount + excluded.amount;

  insert into profit_lines (entry_id, at, position, account_id, shipment_id, merchant_id,
    governorate, amount)
  select l.entry_id, l.at, l.position, l.account_id, e.shipment_id,
    coalesce(s.merchant_id, due.merchant_id), s.governorate, -l.amount
  from added l
  join accounts a on a.id = l.account_id and is_profit(a.kind)
  join ledger_entries e on e.id = l.entry_id and e.at = l.at
  left join shipments s on s.id = e.shipment_id
  -- قيد بلا شحنة، كمكافأة لتاجر: صاحبه في سطر حقه
  left join lateral (
    select o.merchant_id from added x join accounts o on o.id = x.account_id
    where s.id is null and x.entry_id = l.entry_id and o.merchant_id is not null limit 1
  ) due on true;
  return null;
end $$;
--> statement-breakpoint
create trigger ledger_lines_sums after insert on ledger_lines
  referencing new table as added for each statement execute function sum_ledger_lines();
--> statement-breakpoint
insert into ledger_days (day, account_id, amount)
select (at at time zone 'Asia/Baghdad')::date, account_id, sum(amount) from ledger_lines group by 1, 2;
--> statement-breakpoint
insert into profit_lines (entry_id, at, position, account_id, shipment_id, merchant_id, governorate,
  amount)
select l.entry_id, l.at, l.position, l.account_id, e.shipment_id,
  coalesce(s.merchant_id, due.merchant_id), s.governorate, -l.amount
from ledger_lines l
join accounts a on a.id = l.account_id and is_profit(a.kind)
join ledger_entries e on e.id = l.entry_id and e.at = l.at
left join shipments s on s.id = e.shipment_id
left join lateral (
  select o.merchant_id from ledger_lines x join accounts o on o.id = x.account_id
  where s.id is null and x.entry_id = l.entry_id and x.at = l.at and o.merchant_id is not null limit 1
) due on true;
--> statement-breakpoint
alter table ledger_days enable row level security;
--> statement-breakpoint
alter table profit_lines enable row level security;
--> statement-breakpoint
-- الحساب نفسه بسياسته: فرعه وعملته. لا يكتبهما إلا دالة القاعدة
create policy ledger_days_read on ledger_days for select using (
  exists (select 1 from accounts a where a.id = account_id));
--> statement-breakpoint
create policy profit_lines_read on profit_lines for select using (
  exists (select 1 from accounts a where a.id = account_id));
--> statement-breakpoint
grant select on ledger_days, profit_lines to dahab_app;
