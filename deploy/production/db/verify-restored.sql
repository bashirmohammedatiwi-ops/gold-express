-- على النسخة المستعادة بصلاحية قراءة كل الفروع. لقطة واحدة بلا كتابة أو نقاط فحص.
-- يقرأ كل تجميع الأعمدة اللازمة فقط، بلا ربط كل أسطر الدفتر بكل قيد أو حساب على حدة.
with by_account as (
  select account_id, sum(amount) as balance
  from ledger_lines
  group by account_id
), by_entry as (
  -- الجدولان مقسّمان بالوقت. رقم القيد ووقته معاً يعرّفان القيد.
  select entry_id, at, sum(amount) as total
  from ledger_lines
  group by entry_id, at
), reversals as (
  -- بعد الصرف يبقى حق التاجر الأصلي ويعكسه سطر أحدث. لا يمسّ تسليماً جديداً بعده.
  select shipment_id, max(id) as last_id
  from merchant_dues
  where kind in ('delivery_cancelled', 'delivery_undone')
  group by shipment_id
), live_deliveries as (
  select d.shipment_id, count(*) as deliveries
  from merchant_dues d
  left join reversals r on r.shipment_id = d.shipment_id
  where d.kind = 'delivery' and d.void_at is null
    and (r.last_id is null or d.id > r.last_id)
  group by d.shipment_id
)
select
  (select count(*)
   from accounts a full join by_account l on l.account_id = a.id
   where a.id is null or a.balance <> coalesce(l.balance, 0)) as account_mismatches,
  -- لا يصحّ قيد بلا أسطر ولا أسطر بلا قيد ولو كان مجموعها صفراً.
  (select count(*)
   from ledger_entries e full join by_entry l on l.entry_id = e.id and l.at = e.at
   where e.id is null or l.total is distinct from 0) as entry_mismatches,
  (select count(*)
   from (select id from shipments where status in ('delivered', 'partially_delivered')) s
   full join live_deliveries d on d.shipment_id = s.id
   where s.id is null or d.deliveries is distinct from 1) as delivery_mismatches;
