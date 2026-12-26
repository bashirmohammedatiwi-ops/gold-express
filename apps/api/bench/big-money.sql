-- مال التاجر الكبير: سطر لكل تسليم، ودفعة كل أسبوع. آخر أسبوع لم يُدفع، ولم يصل نقد آخر أربعة أيام.
-- بلا قيود في الدفتر، فالمقصود قياس ما يُقرأ من أسطر تاجر واحد
insert into merchant_dues (at, kind, merchant_id, shipment_id, branch_id, amount, cash, fee, cash_at)
select s.status_changed_at, 'delivery', s.merchant_id, s.id, s.origin_branch_id, 20000, 25000, 5000,
  case when s.status_changed_at < now() - interval '4 days' then s.status_changed_at end
from shipments s join merchants m on m.id = s.merchant_id
where m.phone = '07999999999' and s.status = 'delivered';

with weeks as (
  insert into payouts (merchant_id, merchant_name, branch_id, status, method, amount, line_count,
    due_at, created_at, prepared_by, prepared_by_name, paid_at, ended_at, receiver_name)
  select m.id, m.name, m.branch_id, 'paid', 'at_branch', sum(d.amount), count(*),
    max(d.at), max(d.at), (select id from users where branch_id = 100 order by id limit 1), 'محاسب',
    max(d.at), max(d.at), 'صاحبه'
  from merchant_dues d join merchants m on m.id = d.merchant_id
  where m.phone = '07999999999' and d.at < date_trunc('week', now()) - interval '1 week'
  group by m.id, date_trunc('week', d.at)
  returning id, merchant_id, paid_at
)
update merchant_dues d set payout_id = w.id, paid_at = w.paid_at
from weeks w
where d.merchant_id = w.merchant_id and date_trunc('week', d.at) = date_trunc('week', w.paid_at);
