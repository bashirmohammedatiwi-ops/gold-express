-- الدولار مع الدينار. كل سطر مال بعملة واحدة، والعملة من إعداد المعاملة كما نطاق المستخدم.
-- بلا إعداد: الدينار. EVERY يقرأ العملتين لسؤال «هل عليه مال؟» وحده، ولا يُكتب به سطر.
create function app_currency() returns text language sql stable
  as $$ select coalesce(nullif(current_setting('app.currency', true), ''), 'IQD') $$;
--> statement-breakpoint
ALTER TABLE "shipments" DROP CONSTRAINT "shipments_cod_positive";--> statement-breakpoint
DROP INDEX "box_checks_one_open";--> statement-breakpoint
DROP INDEX "cash_closings_one_open";--> statement-breakpoint
DROP INDEX "payouts_one_open";--> statement-breakpoint
DROP INDEX "cash_transfers_one_remit";--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "currency" SET DEFAULT nullif(app_currency(), 'EVERY');--> statement-breakpoint
ALTER TABLE "box_checks" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_closings" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "cod_usd" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD COLUMN "currency" text DEFAULT nullif(app_currency(), 'EVERY') NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "box_checks_one_open" ON "box_checks" USING btree ("owner_id","currency") WHERE "box_checks"."closed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_closings_one_open" ON "cash_closings" USING btree ("courier_id","currency") WHERE "cash_closings"."closed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_one_open" ON "payouts" USING btree ("merchant_id","currency") WHERE "payouts"."status" in ('requested', 'reviewed', 'approved', 'out');--> statement-breakpoint
CREATE UNIQUE INDEX "cash_transfers_one_remit" ON "cash_transfers" USING btree ("branch_id","currency") WHERE "cash_transfers"."kind" = 'remit' and "cash_transfers"."status" in ('approved', 'counted');--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_cod_positive" CHECK ("shipments"."cod_amount" >= 0 and "shipments"."cod_usd" >= 0 and "shipments"."declared_value" >= 0);
--> statement-breakpoint
-- شرط فوق كل سياسة أخرى: لا يصل استعلام إلى مال العملة الأخرى، فلا مجموع يخلطهما ولو نُسي شرطها
create policy accounts_one_currency on accounts as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy ledger_entries_one_currency on ledger_entries as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy merchant_dues_one_currency on merchant_dues as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy cash_closings_one_currency on cash_closings as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy payouts_one_currency on payouts as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy cash_transfers_one_currency on cash_transfers as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
create policy box_checks_one_currency on box_checks as restrictive for all
  using ((select app_currency()) in (currency, 'EVERY'))
  with check (currency = (select app_currency()));
--> statement-breakpoint
-- الحساب نفسه مرة لكل عملة، والقيد بعملة المعاملة
create or replace function post_entry(
  p_kind text, p_at timestamptz, p_branch integer, p_shipment bigint, p_document integer,
  p_actor uuid, p_actor_name text, p_note text, p_lines jsonb
) returns bigint language plpgsql as $$
declare
  entry bigint;
  total bigint;
  keys text[];
begin
  select sum(l.amount), array_agg(account_key(l.kind, l.branch_id, l.user_id, l.merchant_id))
  into total, keys
  from jsonb_to_recordset(p_lines)
    as l(kind text, branch_id integer, user_id uuid, merchant_id integer, amount bigint);
  if total is distinct from 0 then
    raise exception 'entry % does not balance: %', p_kind, total;
  end if;
  insert into accounts (kind, branch_id, user_id, merchant_id)
  select distinct l.kind, l.branch_id, l.user_id, l.merchant_id
  from jsonb_to_recordset(p_lines)
    as l(kind text, branch_id integer, user_id uuid, merchant_id integer)
  where account_key(l.kind, l.branch_id, l.user_id, l.merchant_id)
    <> all (array(select a.owner_key from accounts a
      where a.owner_key = any (keys) and a.currency = app_currency()))
  order by l.kind, l.branch_id, l.user_id, l.merchant_id
  on conflict do nothing;

  -- القفل قبل أخذ الرقم، فأرقام قيود كل حساب بترتيب دخولها فيه ولا يتأخر رقم عن إقفال اليوم
  perform a.id from accounts a
  where a.owner_key = any (keys) and a.currency = app_currency() order by a.id for update;

  insert into ledger_entries (kind, at, branch_id, shipment_id, document_id, actor_id, actor_name, note)
  values (p_kind, p_at, p_branch, p_shipment, p_document, p_actor, p_actor_name, p_note)
  returning id into entry;

  with placed as materialized (
    select a.id as account_id, lines.position, lines.amount
    from rows from (unnest(keys), jsonb_to_recordset(p_lines) as (amount bigint))
        with ordinality as lines(key, amount, position)
      join (select id, owner_key from accounts
        where owner_key = any (keys) and currency = app_currency()) a
        on a.owner_key = lines.key
  ), written as (
    insert into ledger_lines (entry_id, at, position, account_id, amount)
    select entry, p_at, position, account_id, amount from placed
  )
  update accounts a set balance = a.balance + change.amount
  from (select account_id, sum(amount) as amount from placed group by account_id) change
  where a.id = change.account_id;
  return entry;
end $$;
--> statement-breakpoint
create or replace function guard_shipment_amounts() returns trigger language plpgsql as $$
begin
  if app_scope() is null then return new; end if;
  if (old.cod_amount, old.cod_usd, old.declared_value)
      is distinct from (new.cod_amount, new.cod_usd, new.declared_value)
    and not (app_merchant_id() is not null or app_may(array['shipments.write'])) then
    raise exception 'not allowed to change the amount of shipment %', old.number;
  end if;
  -- صاحب الشحنة هو صاحب مالها
  if (old.merchant_id, old.store_id) is distinct from (new.merchant_id, new.store_id)
    and not app_may(array['shipments.write']) then
    raise exception 'not allowed to change the owner of shipment %', old.number;
  end if;
  if (old.fee, old.destination_share) is distinct from (new.fee, new.destination_share)
    and not (app_merchant_id() is not null
      or app_may(array['shipments.write', 'shipments.follow_up'])) then
    raise exception 'not allowed to change the fee of shipment %', old.number;
  end if;
  return new;
end $$;
--> statement-breakpoint
drop trigger shipments_guard_amounts on shipments;
--> statement-breakpoint
create trigger shipments_guard_amounts
  before update of merchant_id, store_id, cod_amount, cod_usd, declared_value, fee, destination_share
  on shipments
  for each row execute function guard_shipment_amounts();
--> statement-breakpoint
create or replace function tell_payout() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  was text := case tg_op when 'UPDATE' then old.status end;
  is_ready boolean := new.status = 'approved' and was is distinct from 'approved'
    and was is distinct from 'out';
  what text := case
    when new.status = 'paid' and was <> 'paid' then 'statement.paid'
    when is_ready then 'statement.ready'
    when was in ('approved', 'out') and new.status in ('cancelled', 'refused')
      then 'statement.cancelled'
    when was = 'approved' and new.status = 'approved' and new.amount <> old.amount
      then 'statement.changed' end;
begin
  if what is not null then
    perform tell_merchant(new.merchant_id, null, 'live', what,
      jsonb_build_object('id', new.id, 'currency', new.currency, 'amount',
        case what when 'statement.cancelled' then old.amount else new.amount end)
      || case when is_ready and new.replaces_id is not null
        then jsonb_build_object('replaces', new.replaces_id) else '{}' end);
  end if;
  return null;
end $$;
