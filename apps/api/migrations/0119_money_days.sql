CREATE TABLE "ledger_days" (
	"account_id" integer NOT NULL,
	"day" date NOT NULL,
	"amount" bigint NOT NULL,
	CONSTRAINT "ledger_days_day_account_id_pk" PRIMARY KEY("day","account_id")
);
--> statement-breakpoint
CREATE TABLE "ledger_months" (
	"month" date NOT NULL,
	"account_id" integer NOT NULL,
	"amount" bigint NOT NULL,
	CONSTRAINT "ledger_months_month_account_id_pk" PRIMARY KEY("month","account_id")
);
--> statement-breakpoint
CREATE TABLE "profit_days" (
	"day" date NOT NULL,
	"account_id" integer NOT NULL,
	"kind" text NOT NULL,
	"branch_id" integer,
	"governorate" text,
	"amount" bigint NOT NULL,
	CONSTRAINT "profit_days_place" UNIQUE NULLS NOT DISTINCT("day","account_id","governorate")
);
--> statement-breakpoint
CREATE TABLE "profit_lines" (
	"entry_id" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"branch_id" integer,
	"merchant_id" integer,
	"shipment_id" bigint,
	"governorate" text,
	"fees" bigint,
	"couriers" bigint,
	"carriers" bigint,
	"compensations" bigint,
	"losses" bigint,
	"expenses" bigint
) partition by range ("at");
--> statement-breakpoint
ALTER TABLE "box_checks" ADD COLUMN "undone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "box_checks" ADD COLUMN "undone_by" uuid;--> statement-breakpoint
ALTER TABLE "box_checks" ADD COLUMN "undone_by_name" text;--> statement-breakpoint
ALTER TABLE "box_checks" ADD COLUMN "undone_note" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "spent_on" date DEFAULT (now() at time zone 'Asia/Baghdad')::date NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_days" ADD CONSTRAINT "ledger_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_months" ADD CONSTRAINT "ledger_months_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_days" ADD CONSTRAINT "profit_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_days" ADD CONSTRAINT "profit_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_lines" ADD CONSTRAINT "profit_lines_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_days_account_idx" ON "ledger_days" USING btree ("account_id","day");--> statement-breakpoint
CREATE INDEX "profit_days_branch_idx" ON "profit_days" USING btree ("branch_id","day");--> statement-breakpoint
CREATE INDEX "profit_lines_branch_idx" ON "profit_lines" USING btree ("branch_id","at","entry_id");--> statement-breakpoint
ALTER TABLE "box_checks" ADD CONSTRAINT "box_checks_undone_by_users_id_fk" FOREIGN KEY ("undone_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_spent_idx" ON "expenses" USING btree ("spent_on");--> statement-breakpoint
CREATE INDEX "expenses_created_idx" ON "expenses" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "expenses_paid_idx" ON "expenses" USING btree ("paid_at") WHERE "expenses"."paid_at" is not null;--> statement-breakpoint
CREATE INDEX "ledger_entries_transfer_idx" ON "ledger_entries" USING btree ("branch_id","at") WHERE "ledger_entries"."kind" in ('transfer_sent', 'transfer_received');--> statement-breakpoint
ALTER TABLE "box_checks" ADD CONSTRAINT "box_checks_undone" CHECK ("box_checks"."undone_at" is null or ("box_checks"."closed_at" is not null and "box_checks"."undone_note" is not null));
--> statement-breakpoint
-- ===== من هنا بخط اليد =====
-- ما سبق أُدخل بلا يوم، فيومه يوم إدخاله
update expenses set spent_on = (created_at at time zone 'Asia/Baghdad')::date;
--> statement-breakpoint
-- شحنة خرجت في يوم وأُعيد خروجها في غيره كانت تُحسب مسلّمة في الثاني بلا خروج. من هنا «إنجاز اليوم 200%»
update branch_days set out_for_delivery = delivered_of_out where delivered_of_out > out_for_delivery;
--> statement-breakpoint
create table profit_lines_other partition of profit_lines default;
--> statement-breakpoint
alter table profit_lines_other enable row level security;
--> statement-breakpoint
select keep_fresh('profit_lines_other'), keep_fresh('ledger_days');
--> statement-breakpoint
create or replace function partitioned_logs() returns text[] language sql immutable as $$
  select array['audit_log', 'shipment_events', 'ledger_entries', 'ledger_lines', 'profit_lines'] $$;
--> statement-breakpoint
-- شهر لكل شهر في الدفتر. ما بعدها يفتحه عامل السيرفر مع بقية السجلات
select ensure_partitions(to_date(right(inhrelid::regclass::text, 7), 'YYYY_MM'), 1) from pg_inherits
  where inhparent = 'ledger_lines'::regclass and inhrelid <> 'ledger_lines_other'::regclass;
--> statement-breakpoint
-- الحسابات التي يُجمع منها الربح. حساب جديد من هذا النوع يُضاف هنا وفي PROFIT_PARTS في المشترك
create function is_profit(p_kind text) returns boolean language sql immutable parallel safe as $$
  select p_kind in ('fee_revenue', 'commission_expense', 'carrier_expense', 'compensation_expense',
    'compensation_recovery', 'difference_expense', 'bad_debt_expense', 'operating_expense') $$;
--> statement-breakpoint
-- يعمل مع كل كتابة في الدفتر. أسطر القيد تصل معاً، وحساباته مقفلة قبله في post_entry،
-- وكل صف هنا لحساب منها، فلا ينتظر قيدان أحدهما الآخر
create function sum_ledger_lines() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into ledger_days as d (day, account_id, amount)
  select (at at time zone 'Asia/Baghdad')::date, account_id, sum(amount) from added
  group by 1, 2 order by 1, 2
  on conflict (day, account_id) do update set amount = d.amount + excluded.amount;
  insert into ledger_months as m (month, account_id, amount)
  select date_trunc('month', at at time zone 'Asia/Baghdad')::date, account_id, sum(amount) from added
  group by 1, 2 order by 1, 2
  on conflict (month, account_id) do update set amount = m.amount + excluded.amount;

  with owners as (
    -- قيد بلا شحنة، كشطب سلفة: صاحبه في سطر حسابه
    select l.entry_id, max(a.merchant_id) as merchant_id
    from added l join accounts a on a.id = l.account_id
    where a.kind in ('merchant_due', 'merchant_advance')
    group by l.entry_id
  ), parts as materialized (
    select l.entry_id, l.at, l.account_id, l.amount, a.kind as account, a.branch_id,
      e.kind, e.shipment_id, s.governorate, coalesce(s.merchant_id, o.merchant_id) as merchant_id
    from added l
      join accounts a on a.id = l.account_id
      join ledger_entries e on e.id = l.entry_id and e.at = l.at
      left join shipments s on s.id = e.shipment_id
      left join owners o on o.entry_id = l.entry_id
    where is_profit(a.kind)
  ), lines as (
    insert into profit_lines (entry_id, at, kind, branch_id, merchant_id, shipment_id, governorate,
      fees, couriers, carriers, compensations, losses, expenses)
    select entry_id, at, kind, branch_id, merchant_id, shipment_id, governorate,
      -sum(amount) filter (where account = 'fee_revenue'),
      sum(amount) filter (where account = 'commission_expense'),
      sum(amount) filter (where account = 'carrier_expense'),
      sum(amount) filter (where account in ('compensation_expense', 'compensation_recovery')),
      sum(amount) filter (where account in ('difference_expense', 'bad_debt_expense')),
      sum(amount) filter (where account = 'operating_expense')
    from parts group by entry_id, at, kind, branch_id, merchant_id, shipment_id, governorate
  )
  insert into profit_days as d (day, account_id, kind, branch_id, governorate, amount)
  select (at at time zone 'Asia/Baghdad')::date, account_id, account, branch_id, governorate,
    -sum(amount)
  from parts group by 1, 2, 3, 4, 5 order by 1, 2, 5
  on conflict (day, account_id, governorate) do update set amount = d.amount + excluded.amount;
  return null;
end $$;
--> statement-breakpoint
create trigger ledger_lines_sums after insert on ledger_lines
  referencing new table as added for each statement execute function sum_ledger_lines();
--> statement-breakpoint
-- ما مضى يمر على الدالة نفسها، فلا يُكتب حسابه مرتين
create temporary table past_lines (like ledger_lines);
--> statement-breakpoint
create trigger past_lines_sums after insert on past_lines
  referencing new table as added for each statement execute function sum_ledger_lines();
--> statement-breakpoint
-- القاعدة تظن كل ربط هنا صفاً واحداً، فتكرر المرور على ملايين الأسطر ولا تنتهي
set local enable_nestloop = off;
--> statement-breakpoint
insert into past_lines select * from ledger_lines;
--> statement-breakpoint
set local enable_nestloop = on;
--> statement-breakpoint
drop table past_lines;
--> statement-breakpoint
alter table ledger_days enable row level security;
--> statement-breakpoint
alter table ledger_months enable row level security;
--> statement-breakpoint
alter table profit_days enable row level security;
--> statement-breakpoint
alter table profit_lines enable row level security;
--> statement-breakpoint
-- لا يكتبها أحد إلا دالة القاعدة
create policy ledger_days_read on ledger_days for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and ((select app_sees_all())
    or exists (select 1 from accounts a where a.id = account_id)))
);
--> statement-breakpoint
create policy ledger_months_read on ledger_months for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and ((select app_sees_all())
    or exists (select 1 from accounts a where a.id = account_id)))
);
--> statement-breakpoint
create policy profit_days_read on profit_days for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])))
);
--> statement-breakpoint
create policy profit_lines_read on profit_lines for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])))
);
--> statement-breakpoint
grant select on ledger_days, ledger_months, profit_days, profit_lines to dahab_app;
