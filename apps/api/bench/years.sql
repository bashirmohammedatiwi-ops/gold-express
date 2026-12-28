-- نسخة أقدم من كل ما انتهى في قاعدة fill، بمستحقاته وقد دُفعت، موزعة على ثلاث سنوات.
-- الأحداث والدفتر مقسمة بالشهر فلا تُكرر. المقصود الجدولان غير المقسمين: الشحنات والمستحقات
create or replace function pg_temp.copy_of(tbl regclass, changed jsonb, source text) returns bigint
language plpgsql as $$
declare
  names text; exprs text; n bigint;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum),
    string_agg(coalesce(changed ->> attname::text, 'x.' || quote_ident(attname)), ', ' order by attnum)
  into names, exprs
  from pg_attribute where attrelid = tbl and attnum > 0 and not attisdropped and attgenerated = '';
  execute format('insert into %s (%s) overriding system value select %s from %s', tbl, names, exprs, source);
  get diagnostics n = row_count;
  return n;
end $$;

create temp table old_ones as
select s.id, nextval(pg_get_serial_sequence('shipments', 'id')) as new_id,
  make_interval(days => 40 + (s.id * 7919 % 1056)::int) as ago
from shipments s
where s.status in ('delivered', 'returned', 'lost', 'cancelled')
  and s.number not like 'BIG%' and s.number not like 'OLD%'
order by 3;
create unique index on old_ones (id) include (new_id, ago);
analyze old_ones;

select pg_temp.copy_of('shipments', '{
  "id": "o.new_id",
  "number": "''OLD'' || o.new_id",
  "tracking_token": "''old'' || o.new_id",
  "created_at": "x.created_at - o.ago",
  "status_changed_at": "x.status_changed_at - o.ago",
  "went_out_at": "x.went_out_at - o.ago",
  "shown_at": "x.shown_at - o.ago"
}', 'old_ones o join shipments x on x.id = o.id') as shipments;

select pg_temp.copy_of('merchant_dues', '{
  "id": "nextval(pg_get_serial_sequence(''merchant_dues'', ''id''))",
  "shipment_id": "o.new_id",
  "at": "x.at - o.ago",
  "cash_at": "coalesce(x.cash_at, x.at) - o.ago",
  "paid_at": "coalesce(x.paid_at, x.at) - o.ago",
  "void_at": "x.void_at - o.ago",
  "closing_id": "null",
  "payout_id": "null"
}', 'old_ones o join merchant_dues x on x.shipment_id = o.id') as dues;

drop table old_ones;
