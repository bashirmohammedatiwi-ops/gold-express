ALTER TABLE "accounts" ADD COLUMN "owner_key" text GENERATED ALWAYS AS (account_key(kind, branch_id, user_id, merchant_id)) STORED NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_owner_key" ON "accounts" USING btree ("owner_key","currency");
--> statement-breakpoint
drop index accounts_owner;
--> statement-breakpoint
-- كما في 0008، ويجد الحساب بعموده. قبلها كان كل قيد يقرأ الحسابات كلها،
-- لأن account_key ليست leakproof فلا يسبق فهرسُها سياسةَ العزل
create or replace function post_entry(
  p_kind text, p_at timestamptz, p_branch integer, p_shipment bigint, p_document integer,
  p_actor uuid, p_actor_name text, p_note text, p_lines jsonb
) returns bigint language plpgsql as $$
declare
  entry bigint;
  total bigint;
begin
  select sum((line->>'amount')::bigint) into total from jsonb_array_elements(p_lines) line;
  if total is distinct from 0 then
    raise exception 'entry % does not balance: %', p_kind, total;
  end if;
  insert into accounts (kind, branch_id, user_id, merchant_id)
  select distinct l.kind, l.branch_id, l.user_id, l.merchant_id
  from jsonb_to_recordset(p_lines)
    as l(kind text, branch_id integer, user_id uuid, merchant_id integer)
  where not exists (
    select 1 from accounts a where a.owner_key
      = account_key(l.kind, l.branch_id, l.user_id, l.merchant_id)
  )
  order by l.kind, l.branch_id, l.user_id, l.merchant_id
  on conflict do nothing;

  -- القفل قبل أخذ الرقم، فأرقام قيود كل حساب بترتيب دخولها فيه ولا يتأخر رقم عن إقفال اليوم
  perform a.id from accounts a
  where a.owner_key = any (array(
    select account_key(l.kind, l.branch_id, l.user_id, l.merchant_id) from jsonb_to_recordset(p_lines)
      as l(kind text, branch_id integer, user_id uuid, merchant_id integer)))
  order by a.id for update;

  insert into ledger_entries (kind, at, branch_id, shipment_id, document_id, actor_id, actor_name, note)
  values (p_kind, p_at, p_branch, p_shipment, p_document, p_actor, p_actor_name, p_note)
  returning id into entry;

  with lines as materialized (
    select l.amount, account_key(l.kind, l.branch_id, l.user_id, l.merchant_id) as key,
      row_number() over () as position
    from jsonb_to_recordset(p_lines)
      as l(kind text, branch_id integer, user_id uuid, merchant_id integer, amount bigint)
  ), placed as materialized (
    select a.id as account_id, lines.position, lines.amount
    from lines join accounts a on a.owner_key = lines.key
  ), written as (
    insert into ledger_lines (entry_id, at, position, account_id, amount)
    select entry, p_at, position, account_id, amount from placed
  )
  update accounts a set balance = a.balance + change.amount
  from (select account_id, sum(amount) as amount from placed group by account_id) change
  where a.id = change.account_id;
  return entry;
end $$;
