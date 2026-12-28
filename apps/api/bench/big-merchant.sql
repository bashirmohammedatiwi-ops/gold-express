-- تاجر كبير له ثلاث سنوات: 800 شحنة في اليوم، كلها منتهية إلا أيامه الأخيرة.
-- بلا أحداث، فالمقصود قياس ما يُقرأ من جدول الشحنات عن تاجر واحد
with big as (
  insert into merchants (name, phone, branch_id) values ('التاجر الكبير', '07999999999', 100)
  returning id, name, branch_id
), destinations as (
  select a.*, row_number() over (order by id) - 1 as n, count(*) over () as total from areas a
)
insert into shipments (number, tracking_token, merchant_id, merchant_name, recipient_name,
  recipient_phone, governorate, area_id, address, cod_amount, pieces, allow_open, fee, fee_source,
  destination_share, status, origin_branch_id, destination_branch_id, current_branch_id,
  holder_type, created_at, status_changed_at)
select 'BIG' || i, 'big' || i, big.id, big.name, 'زبون', '0782' || lpad((i % 9999999)::text, 7, '0'),
  d.governorate, d.id, d.name, 25000, 1, false, 5000, 'general', 3000,
  case when i > 876000 - 1600 then 'at_warehouse' when i % 10 = 0 then 'returned' else 'delivered' end,
  big.branch_id, d.branch_id, big.branch_id,
  case when i > 876000 - 1600 then 'branch' when i % 10 = 0 then 'merchant' else 'customer' end,
  now() - interval '1095 days' + i * interval '108 seconds',
  now() - interval '1095 days' + i * interval '108 seconds'
from generate_series(1, 876000) i cross join big
join destinations d on d.n = i % d.total;

-- صاحب حسابه، ومنه تُقاس شاشات تطبيق التاجر
insert into merchant_members
  (merchant_id, full_name, phone, job, powers, all_stores, discount_per_shipment, discount_per_day)
select id, name, phone, 'owner', 
  '{fee.read,amount.approve,claims.open,exports.download,money.use,team.manage}', true, 0, 0
from merchants where phone = '07999999999';
