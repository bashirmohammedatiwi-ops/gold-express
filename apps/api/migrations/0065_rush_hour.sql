-- ما أبطأه ضغط ساعة الذروة. القياس في docs/performance.md

-- المفتاح يُحسب قبل الربط بالحسابات. لو حُسب داخله لما أمن له العزل، فتقرأ القاعدة كل الحسابات مع كل قيد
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
    <> all (array(select a.owner_key from accounts a where a.owner_key = any (keys)))
  order by l.kind, l.branch_id, l.user_id, l.merchant_id
  on conflict do nothing;

  -- القفل قبل أخذ الرقم، فأرقام قيود كل حساب بترتيب دخولها فيه ولا يتأخر رقم عن إقفال اليوم
  perform a.id from accounts a where a.owner_key = any (keys) order by a.id for update;

  insert into ledger_entries (kind, at, branch_id, shipment_id, document_id, actor_id, actor_name, note)
  values (p_kind, p_at, p_branch, p_shipment, p_document, p_actor, p_actor_name, p_note)
  returning id into entry;

  with placed as materialized (
    select a.id as account_id, lines.position, lines.amount
    from rows from (unnest(keys), jsonb_to_recordset(p_lines) as (amount bigint))
        with ordinality as lines(key, amount, position)
      join (select id, owner_key from accounts where owner_key = any (keys)) a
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

-- الشحنات المفتوحة في كل فرع يراه القارئ. تعمل بصلاحية المالك لتقرأ من الفهرس وحده، ولا ترجع غير الأعداد
create function open_shipments_of(p_branches integer[], p_late_hours integer) returns table (
  branch_id integer, fresh integer, picked_up integer, at_warehouse integer,
  in_transit integer, out_for_delivery integer, late integer
) language plpgsql stable security definer set search_path = public as $$
begin
  if not app_may(array['shipments.read', 'shipments.carry', 'shipments.store']) then return; end if;
  return query
  select s.current_branch_id,
    (count(*) filter (where s.status = 'new'))::integer,
    (count(*) filter (where s.status = 'picked_up'))::integer,
    (count(*) filter (where s.status = 'at_warehouse'))::integer,
    (count(*) filter (where s.status = 'in_transit'))::integer,
    (count(*) filter (where s.status = 'out_for_delivery'))::integer,
    (count(*) filter (where s.status_changed_at < now() - make_interval(hours => p_late_hours)))::integer
  from shipments s
  where s.current_branch_id = any (p_branches)
    and s.status in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')
    and ((select app_sees_all()) or s.current_branch_id = any ((select app_branch_ids())::integer[]))
  group by s.current_branch_id;
end $$;
--> statement-breakpoint
revoke all on function open_shipments_of(integer[], integer) from public;
--> statement-breakpoint
grant execute on function open_shipments_of(integer[], integer) to dahab_app;
