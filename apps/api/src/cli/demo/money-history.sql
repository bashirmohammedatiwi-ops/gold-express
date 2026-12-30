-- مال الشحنات الوهمية كما كان سيُكتب لو مرت كلها بالنظام: حق كل تاجر، وإقفال كل مندوب آخر يومه،
-- وتوريد الفرع للإدارة، وتمويله قبل موعد الدفع، ودفعات التجار، وجرد الصناديق وإقفال الأيام.
-- يُكتب جملة واحدة لا قيداً قيداً، والفحص الليلي بعده يثبت أن الدفتر متوازن.
-- نقد اليوم بذمة المندوبين، ونقد أمس في صناديق الفروع.
create function pg_temp.day_of(at timestamptz) returns date language sql immutable
  as $$ select (at at time zone 'Asia/Baghdad')::date $$;
create function pg_temp.at_hour(day date, hours numeric) returns timestamptz language sql immutable
  as $$ select (day + hours * interval '1 hour') at time zone 'Asia/Baghdad' $$;
create function pg_temp.notes_of(total bigint) returns jsonb language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    '50000', nullif(total / 50000, 0), '25000', nullif(total % 50000 / 25000, 0),
    '10000', nullif(total % 25000 / 10000, 0), '5000', nullif(total % 25000 % 10000 / 5000, 0),
    '1000', nullif(total % 5000 / 1000, 0), '500', nullif(total % 1000 / 500, 0),
    '250', nullif(total % 500 / 250, 0))) $$;

create temp table demo_staff as
select b.id as branch_id, cashier.id as cashier_id, cashier.full_name as cashier_name,
  manager.id as manager_id, manager.full_name as manager_name,
  courier.id as courier_id, courier.full_name as courier_name,
  hq.id as hq_id, hq.full_name as hq_name, admin.id as admin_id, admin.full_name as admin_name
from branches b
cross join lateral (
  select id, full_name from users where branch_id = b.id and role = 'accountant' order by id limit 1
) cashier
cross join lateral (
  select id, full_name from users where branch_id = b.id and role = 'courier' order by id limit 1
) courier
left join lateral (
  select id, full_name from users where branch_id = b.id and role = 'branch_manager' limit 1
) manager on true
cross join (
  select id, full_name from users where scope = 'company' and role = 'accountant' order by id limit 1
) hq
cross join (
  select id, full_name from users where role = 'hq_admin' order by id limit 1
) admin;
analyze demo_staff;

insert into merchant_dues (at, kind, merchant_id, shipment_id, branch_id, amount, cash, fee,
  commission, courier_id)
select status_changed_at, 'delivery', merchant_id, id, current_branch_id, cod_amount - fee,
  cod_amount, fee, 2000, courier_id
from shipments where status = 'delivered' and courier_id is not null and cod_amount > 0
order by status_changed_at;
analyze merchant_dues;

-- في بعض الفروع مندوبان لم يُعدّ نقدهما منذ أمس
create temp table demo_closings as
select nextval(pg_get_serial_sequence('cash_closings', 'id'))::int as id, c.*
from (
  select d.courier_id, d.branch_id, pg_temp.day_of(d.at) as day,
    pg_temp.at_hour(pg_temp.day_of(d.at), 21.25) as at, sum(d.cash)::bigint as owed, count(*)::int as shipments,
    sum(d.commission)::bigint as commission, sum(d.cash - d.commission)::bigint as counted
  from merchant_dues d
  join (
    select id, branch_id % 3 = 1 and row_number() over (partition by branch_id order by id) in (3, 4) as is_late
    from users where role = 'courier'
  ) u on u.id = d.courier_id
  where pg_temp.day_of(d.at) < pg_temp.day_of(now()) - u.is_late::int
  group by 1, 2, 3
  order by 3, 2, 1
) c;
analyze demo_closings;
insert into cash_closings (id, courier_id, courier_name, branch_id, cashier_id, cashier_name,
  started_at, owed, shipments, commission, counted, closed_at)
overriding system value
select c.id, c.courier_id, u.full_name, c.branch_id, s.cashier_id, s.cashier_name,
  c.at, c.owed, c.shipments, c.commission, c.counted, c.at
from demo_closings c join users u on u.id = c.courier_id join demo_staff s on s.branch_id = c.branch_id;
insert into cash_counts (closing_id, position, notes, total, counted_by, counted_by_name, at)
select c.id, 1, pg_temp.notes_of(c.counted), c.counted, s.cashier_id, s.cashier_name, c.at
from demo_closings c join demo_staff s on s.branch_id = c.branch_id order by c.id;
update merchant_dues d set closing_id = c.id, cash_at = c.at
from demo_closings c where c.courier_id = d.courier_id and c.day = pg_temp.day_of(d.at);

-- يُدفع لكل تاجر كل ثلاثة أيام عما وصل نقده قبل يومين
create temp table demo_payouts as
select nextval(pg_get_serial_sequence('payouts', 'id'))::int as id, p.*
from (
  select d.merchant_id, m.name as merchant_name, m.branch_id, pay.day,
    pg_temp.at_hour(pay.day, 12) as at, sum(d.amount)::bigint as amount, count(*)::int as line_count
  from merchant_dues d
  join merchants m on m.id = d.merchant_id
  cross join lateral (
    select pg_temp.day_of(d.cash_at) + 4 - (pg_temp.day_of(d.cash_at) + 1 - date '2024-01-01') % 3
      as day
  ) pay
  where pay.day < pg_temp.day_of(now())
  group by 1, 2, 3, 4 having sum(d.amount) >= 25000
  order by 4, 3, 1
) p;
analyze demo_payouts;
insert into payouts (id, merchant_id, merchant_name, branch_id, status, method, amount, line_count,
  due_at, created_at, prepared_by, prepared_by_name, reviewed_by, reviewed_by_name, approved_by,
  approved_by_name, approved_at, paid_by, paid_by_name, receiver_name, paid_at, ended_at)
overriding system value
select p.id, p.merchant_id, p.merchant_name, p.branch_id, 'paid', 'at_branch', p.amount,
  p.line_count, p.at + interval '1 day', p.at - interval '3 hours', s.cashier_id, s.cashier_name,
  s.cashier_id, s.cashier_name, coalesce(s.manager_id, s.admin_id),
  coalesce(s.manager_name, s.admin_name), p.at - interval '1 hour', s.cashier_id, s.cashier_name,
  p.merchant_name, p.at, p.at
from demo_payouts p join demo_staff s on s.branch_id = p.branch_id;
update merchant_dues d set payout_id = p.id, paid_at = p.at
from demo_payouts p
where p.merchant_id = d.merchant_id
  and p.day = pg_temp.day_of(d.cash_at) + 4 - (pg_temp.day_of(d.cash_at) + 1 - date '2024-01-01') % 3;

-- يورّد الفرع نقد كل يوم في ظهر اليوم التالي، وتموّله الإدارة صباح يوم الدفع
create temp table demo_transfers as
select nextval(pg_get_serial_sequence('cash_transfers', 'id'))::int as id, t.*
from (
  select 'remit' as kind, branch_id, sum(counted)::bigint as amount,
    pg_temp.at_hour(day + 1, 11) as sent_at, pg_temp.at_hour(day + 1, 17) as received_at
  from demo_closings where day < pg_temp.day_of(now()) - 1 group by branch_id, day
  union all
  select 'fund', branch_id, sum(amount)::bigint, pg_temp.at_hour(day, 8), pg_temp.at_hour(day, 9.5)
  from demo_payouts group by branch_id, day
  order by sent_at, branch_id
) t;
analyze demo_transfers;
insert into cash_transfers (id, kind, branch_id, status, created_at, approved_by, approved_by_name,
  required, sums, sender_id, sender_name, seal, carrier_id, carrier_name, sent, sent_at,
  receiver_id, receiver_name, received, received_at)
overriding system value
select t.id, t.kind, t.branch_id, 'received', t.sent_at - interval '1 hour',
  case t.kind when 'remit' then coalesce(s.manager_id, s.admin_id) else s.admin_id end,
  case t.kind when 'remit' then coalesce(s.manager_name, s.admin_name) else s.admin_name end,
  t.amount,
  case t.kind when 'remit' then jsonb_build_object('boxes', t.amount, 'own', t.amount, 'float', 0,
    'payouts', 0, 'flagged', 0) end,
  case t.kind when 'remit' then s.cashier_id else s.hq_id end,
  case t.kind when 'remit' then s.cashier_name else s.hq_name end,
  'S-' || 1000 + t.id, s.courier_id, s.courier_name, t.amount, t.sent_at,
  case t.kind when 'remit' then s.hq_id else s.cashier_id end,
  case t.kind when 'remit' then s.hq_name else s.cashier_name end, t.amount, t.received_at
from demo_transfers t join demo_staff s on s.branch_id = t.branch_id;
insert into cash_counts (transfer_id, side, position, notes, total, counted_by, counted_by_name, at)
select t.id, side, 1, pg_temp.notes_of(t.sent), t.sent,
  case side when 'send' then t.sender_id else t.receiver_id end,
  case side when 'send' then t.sender_name else t.receiver_name end,
  case side when 'send' then t.sent_at else t.received_at end
from cash_transfers t cross join (values ('send'), ('receive')) sides (side) order by t.id;

-- رقم القيد يتبع وقته، لأن الدفتر يُقرأ به
create temp table demo_entries as
select nextval(pg_get_serial_sequence('ledger_entries', 'id')) as id, e.*
from (
  select 'delivery' as kind, d.at, d.branch_id, d.shipment_id, null::int as document_id,
    d.courier_id as actor_id
  from merchant_dues d
  union all
  select 'courier_closing', c.at, c.branch_id, null, c.id, s.cashier_id
  from demo_closings c join demo_staff s on s.branch_id = c.branch_id
  union all
  select 'payout', p.at, p.branch_id, null, p.id, s.cashier_id
  from demo_payouts p join demo_staff s on s.branch_id = p.branch_id
  union all
  select 'transfer_sent', sent_at, branch_id, null, id, sender_id
  from cash_transfers
  union all
  select 'transfer_received', received_at, branch_id, null, id, receiver_id
  from cash_transfers
  order by at
) e;
analyze demo_entries;
insert into ledger_entries (id, kind, at, branch_id, shipment_id, document_id, actor_id, actor_name)
overriding system value
select e.id, e.kind, e.at, e.branch_id, e.shipment_id, e.document_id, e.actor_id, u.full_name
from demo_entries e join users u on u.id = e.actor_id;

-- المدين موجب والدائن سالب، كما في shared/src/money.ts
create temp table demo_lines as
select e.id as entry_id, e.at, l.*
from demo_entries e join merchant_dues d on d.shipment_id = e.shipment_id
cross join lateral (values
  (1, 'courier_cash', null::int, d.courier_id, null::int, d.cash),
  (2, 'merchant_due', null, null, d.merchant_id, -d.amount),
  (3, 'fee_revenue', d.branch_id, null, null, -d.fee),
  (4, 'commission_expense', d.branch_id, null, null, d.commission),
  (5, 'courier_commission', null, d.courier_id, null, -d.commission)
) l (position, kind, branch_id, user_id, merchant_id, amount)
where e.kind = 'delivery'
union all
select e.id, e.at, l.*
from demo_entries e join demo_closings c on c.id = e.document_id
cross join lateral (values
  (1, 'cash_box', c.branch_id, e.actor_id, null::int, c.counted),
  (2, 'courier_commission', null, c.courier_id, null, c.commission),
  (3, 'courier_cash', null, c.courier_id, null, -c.owed)
) l
where e.kind = 'courier_closing'
union all
select e.id, e.at, l.*
from demo_entries e join demo_payouts p on p.id = e.document_id
cross join lateral (values
  (1, 'merchant_due', null::int, null::uuid, p.merchant_id, p.amount),
  (2, 'cash_box', p.branch_id, e.actor_id, null, -p.amount)
) l
where e.kind = 'payout'
union all
select e.id, e.at, l.*
from demo_entries e join cash_transfers t on t.id = e.document_id
cross join lateral (values
  (1, 'cash_in_transit', null::int, t.sender_id, null::int,
    case e.kind when 'transfer_sent' then t.sent else -t.sent end),
  -- القيد باسم الفرع من الطرفين، والصندوق صندوق من أرسل أو من استلم
  (2, 'cash_box', case when (t.kind = 'remit') = (e.kind = 'transfer_sent') then t.branch_id end,
    e.actor_id, null,
    case e.kind when 'transfer_sent' then -t.sent else t.sent end)
) l
where e.kind in ('transfer_sent', 'transfer_received');
insert into accounts (kind, branch_id, user_id, merchant_id)
select distinct kind, branch_id, user_id, merchant_id from demo_lines;
analyze accounts;
insert into ledger_lines (entry_id, at, position, account_id, amount)
select l.entry_id, l.at, l.position, a.id, l.amount
from demo_lines l join accounts a on a.owner_key
  = account_key(l.kind, l.branch_id, l.user_id, l.merchant_id)
order by l.entry_id, l.position;
update accounts a set balance = s.amount
from (select account_id, sum(amount) as amount from ledger_lines group by 1) s
where s.account_id = a.id;

-- كل ليلة يُجرد الصندوق فيطابق، ثم يعتمد المدير اليوم. من بقي نقد أمس عنده لم يُقفل يومه بعد
create temp table demo_nights as
select a.branch_id, pg_temp.day_of(e.at) as day, max(e.id) as last_entry_id,
  coalesce(sum(l.amount) filter (where e.kind = 'courier_closing'), 0) as couriers,
  coalesce(sum(l.amount) filter (where e.kind = 'transfer_received'), 0) as funded,
  coalesce(sum(l.amount) filter (where e.kind = 'payout'), 0) as payouts,
  coalesce(sum(l.amount) filter (where e.kind = 'transfer_sent'), 0) as sent,
  (sum(sum(l.amount)) over (partition by a.branch_id order by pg_temp.day_of(e.at)))::bigint as closing,
  sum(l.amount) as change
from accounts a join ledger_lines l on l.account_id = a.id join ledger_entries e
  on e.id = l.entry_id and e.at = l.at
where a.kind = 'cash_box' and a.branch_id is not null
group by 1, 2;
insert into box_checks (branch_id, owner_id, owner_name, expected, last_entry_id, counted,
  checked_at, closed_at)
select n.branch_id, s.cashier_id, s.cashier_name, n.closing, n.last_entry_id, n.closing,
  pg_temp.at_hour(n.day, 22), pg_temp.at_hour(n.day, 22)
from demo_nights n join demo_staff s on s.branch_id = n.branch_id order by n.day, n.branch_id;
insert into cash_counts (box_check_id, position, notes, total, counted_by, counted_by_name, at)
select id, 1, pg_temp.notes_of(counted), counted, owner_id, owner_name, checked_at
from box_checks order by id;
insert into branch_closings (branch_id, day, closed_at, closed_by, closed_by_name, last_entry_id,
  sums, absent)
select n.branch_id, n.day, pg_temp.at_hour(n.day, 22.5), s.manager_id, s.manager_name,
  n.last_entry_id, jsonb_build_object('opening', n.closing - n.change, 'couriers', n.couriers,
    'funded', n.funded, 'payouts', n.payouts, 'expenses', 0, 'sent', n.sent, 'other', 0,
    'closing', n.closing), 0
from demo_nights n join demo_staff s on s.branch_id = n.branch_id
where s.manager_id is not null
  -- ثلث الفروع التجريبية متأخر بإقفال ليلتين. لوحة الإقليم تسأل عن قبل أمس
  -- قبل السادسة بتوقيت بغداد، وعن أمس بعدها. يبقى الفرع متأخراً على جانبي الحد.
  and n.day < pg_temp.day_of(now()) - 2 * (n.branch_id % 3 = 1)::int
order by n.day, n.branch_id;
analyze cash_closings, cash_counts, payouts, cash_transfers, ledger_entries, ledger_lines,
  accounts, box_checks, branch_closings, merchant_dues;
drop table demo_staff, demo_closings, demo_payouts, demo_transfers, demo_entries, demo_lines,
  demo_nights;
