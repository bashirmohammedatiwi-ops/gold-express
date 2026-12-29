CREATE TABLE "partner_commissions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "partner_commissions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"partner_id" integer NOT NULL,
	"way" text NOT NULL,
	"value" bigint NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"reason" text NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	CONSTRAINT "partner_commissions_value" CHECK ("partner_commissions"."value" > 0 and ("partner_commissions"."way" <> 'percent' or "partner_commissions"."value" <= 100)),
	CONSTRAINT "partner_commissions_other_decides" CHECK ("partner_commissions"."status" = 'refused' or "partner_commissions"."decided_by" <> "partner_commissions"."prepared_by"),
	CONSTRAINT "partner_commissions_decided" CHECK (("partner_commissions"."status" = 'waiting') = ("partner_commissions"."decided_at" is null)),
	CONSTRAINT "partner_commissions_starts" CHECK ("partner_commissions"."status" <> 'agreed' or "partner_commissions"."starts_at" is not null),
	CONSTRAINT "partner_commissions_period" CHECK ("partner_commissions"."ends_at" >= "partner_commissions"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "profit_lines" ADD COLUMN "partners" bigint;--> statement-breakpoint
ALTER TABLE "partner_links" ADD COLUMN "active_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_partner_id_partners_merchant_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_commissions_partner_idx" ON "partner_commissions" USING btree ("partner_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_commissions_one_waiting" ON "partner_commissions" USING btree ("partner_id") WHERE "partner_commissions"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "merchant_dues_commission_idx" ON "merchant_dues" USING btree ("merchant_id","at") WHERE "merchant_dues"."kind" = 'partner_commission' and "merchant_dues"."void_at" is null;--> statement-breakpoint
CREATE INDEX "partner_links_member_idx" ON "partner_links" USING btree ("merchant_id") WHERE "partner_links"."active_from" is not null;
--> statement-breakpoint
-- ===== من هنا بخط اليد =====
-- من خرج من شريكه لا يُعرف متى دخله، ولا عمولة قبل اليوم، فيبقى فارغاً
update partner_links set active_from = decided_at where status = 'active';
--> statement-breakpoint
-- عمولة سارية واحدة لكل شريك في أي وقت
alter table partner_commissions add constraint partner_commissions_no_overlap exclude using gist (
  partner_id with =, tstzrange(starts_at, ends_at) with &&
) where (status = 'agreed');
--> statement-breakpoint
alter table partner_commissions enable row level security;
--> statement-breakpoint
create policy partner_commissions_system on partner_commissions for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy partner_commissions_staff_read on partner_commissions for select using (
  (select app_is_staff()) and exists (select 1 from merchants m where m.id = partner_commissions.partner_id)
);
--> statement-breakpoint
create policy partner_commissions_staff_write on partner_commissions for all using (
  (select app_is_staff()) and (select app_can_for_company('partners.write'))
);
--> statement-breakpoint
create policy partner_commissions_own on partner_commissions for select using (
  partner_id = (select app_merchant_id()) and (select app_member_may('money.use'))
);
--> statement-breakpoint
grant select, insert, update on partner_commissions to dahab_app;
--> statement-breakpoint
-- الشريك من بوابته: حاله، ومن تجاره
create policy partners_own on partners for select using (merchant_id = (select app_merchant_id()));
--> statement-breakpoint
create policy partner_links_partner on partner_links for select using (
  partner_id = (select app_merchant_id()) and (select app_member_sees_all())
);
--> statement-breakpoint
-- نصيب الشريك يصير جاهزاً مع نقد الشحنة نفسها، من أي طريق وصل: عدّ مندوب أو تسوية شركة توصيل
create function commission_follows_cash() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  update merchant_dues set cash_at = new.cash_at
  where shipment_id = new.shipment_id and kind = 'partner_commission'
    and cash_at is null and void_at is null;
  return null;
end $$;
--> statement-breakpoint
create trigger merchant_dues_commission_cash after update of cash_at on merchant_dues
  for each row when (new.kind = 'delivery' and old.cash_at is null and new.cash_at is not null)
  execute function commission_follows_cash();
--> statement-breakpoint
create or replace function is_profit(p_kind text) returns boolean language sql immutable parallel safe as $$
  select p_kind in ('fee_revenue', 'commission_expense', 'carrier_expense', 'partner_expense',
    'compensation_expense', 'compensation_recovery', 'difference_expense', 'bad_debt_expense',
    'operating_expense') $$;
--> statement-breakpoint
-- كما في 0119، ومعها عمود عمولات الشركاء
create or replace function sum_ledger_lines() returns trigger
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
      fees, couriers, carriers, partners, compensations, losses, expenses)
    select entry_id, at, kind, branch_id, merchant_id, shipment_id, governorate,
      -sum(amount) filter (where account = 'fee_revenue'),
      sum(amount) filter (where account = 'commission_expense'),
      sum(amount) filter (where account = 'carrier_expense'),
      sum(amount) filter (where account = 'partner_expense'),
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
