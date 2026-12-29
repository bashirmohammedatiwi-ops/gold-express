-- أيام الفروع: المسح، وكشوف المندوبين، والرحلات بكلفتها، والمصروفات، والملفات، والتغطيات، والسجل
create temp table bench_people as
select branch_id, min(id::text) filter (where role = 'operations')::uuid as store,
  min(id::text) filter (where role = 'branch_manager')::uuid as manager,
  min(id::text) filter (where role = 'accountant')::uuid as cashier,
  max(id::text) filter (where role = 'accountant')::uuid as cashier2,
  min(id::text) filter (where role = 'courier')::uuid as courier
from users where branch_id is not null group by branch_id;
create temp table bench_admin as select id, full_name from users where role = 'hq_admin' limit 1;

-- ثلاث مسحات لكل شحنة في آخر 15 يوماً. والفرع 100 بحجم أكبر فرع: 1,500 مسحة في اليوم 90 يوماً
insert into scan_sessions (kind, branch_id, opened_by, opened_by_name, created_at, closed_at, scanned)
select k.kind, p.branch_id, p.store, 'موظف المخزن', d.at, d.at + interval '3 hours', 20
from bench_people p, (values ('receive'), ('load'), ('go_out')) k (kind),
  lateral (select now() - d * interval '1 day' as at
    from generate_series(0, case when p.branch_id = 100 then 89 else 14 end) d) d;
create temp table bench_sessions as
select id, branch_id, opened_by, created_at, row_number() over (partition by branch_id, created_at::date order by id) as n
from scan_sessions;
create index on bench_sessions (branch_id);
analyze bench_sessions;
insert into scans (session_id, request_id, code, shipment_id, count, refusal, message, actor_id, at)
select s.id, gen_random_uuid(), p.number, p.id, 1,
  case when p.id % 20 = 0 then (array['already_scanned', 'other_courier', 'not_on_trip'])[1 + p.id % 3] end,
  'تم', s.opened_by, p.created_at + s.n * interval '1 minute'
from shipments p join bench_sessions s
  on s.branch_id = p.origin_branch_id and s.created_at::date = p.created_at::date
where p.created_at > now() - interval '15 days';
insert into scans (session_id, request_id, code, count, refusal, message, actor_id, at)
select s.id, gen_random_uuid(), (1000000000 + i)::text, 1,
  case when i % 20 = 0 then (array['already_scanned', 'other_courier', 'not_on_trip'])[1 + i % 3] end,
  'تم', s.opened_by, s.created_at + i * interval '20 seconds'
from bench_sessions s, generate_series(1, 500) i where s.branch_id = 100;

-- كشف لكل مندوب كل يوم، وفيه ما خرج معه
create temp table bench_lists as
select row_number() over (order by day, courier_id) + (select coalesce(max(id), 0) from courier_manifests) as id, t.*
from (select courier_id, went_out_at::date as day, min(current_branch_id) as branch_id, min(went_out_at) as at,
    array_agg(id) as ids from shipments
  where courier_id is not null and went_out_at > now() - interval '45 days'
    and status in ('delivered', 'returned') group by 1, 2) t;
insert into courier_manifests (id, branch_id, courier_id, courier_name, day, opened_at, left_at)
overriding system value select id, branch_id, courier_id, 'مندوب', day, at, at + interval '9 hours' from bench_lists;
insert into manifest_items (manifest_id, shipment_id, added_at, ending, ended_at)
select id, unnest(ids), at, 'delivered', at + interval '5 hours' from bench_lists on conflict do nothing;
select setval(pg_get_serial_sequence('courier_manifests', 'id'), (select max(id) from courier_manifests));

-- مسار من كل فرع إلى عشرة، مع ما عنده منها، ورحلة في كل يوم على ثلاثة منها، شهران
insert into branch_routes (from_branch_id, to_branch_id, carried_by, hauler_name, cost_center, cost_outskirts)
select b, 1 + (b + n * 37) % 500, case when n % 2 = 0 then 'courier' else 'company' end,
  case when n % 2 = 1 then 'شركة نقل' end, 500, 750
from generate_series(1, 500) b, generate_series(1, 10) n on conflict do nothing;
insert into trips (from_branch_id, to_branch_id, driver_id, driver_name, status, expected_at, opened_by, created_at,
  left_at, arrived_at, closed_at, carried_by, hauler_name, center_count, outskirts_count, route_cost, cost)
select b, 1 + (b + n * 37) % 500, p.courier, 'سائق', 'closed', d.at + interval '8 hours', p.store, d.at,
  d.at + interval '1 hour', d.at + interval '8 hours', d.at + interval '9 hours',
  case when n % 2 = 0 then 'courier' else 'company' end, case when n % 2 = 1 then 'شركة نقل' end, 30, 10, 22500, 22500
from generate_series(1, 500) b join bench_people p on p.branch_id = b, generate_series(1, 3) n,
  lateral (select now() - d * interval '1 day' as at from generate_series(1, 60) d) d;

-- مصروفان لكل فرع كل يوم، أربعة أشهر
insert into expenses (branch_id, category, amount, description, status, created_at, spent_on, prepared_by, prepared_by_name,
  decided_by, decided_by_name, decided_at, paid_by, paid_by_name, paid_at)
select p.branch_id, (array['rent', 'salaries', 'transport', 'fuel', 'utilities', 'other'])[1 + (d + n) % 6],
  25000 + 1000 * (d % 7), 'مصروف لقياس السرعة', case when d < 2 then 'requested' else 'paid' end, at, at::date,
  p.cashier, 'محاسب', case when d >= 2 then p.manager end, case when d >= 2 then 'مدير' end, case when d >= 2 then at end,
  case when d >= 2 then p.cashier end, case when d >= 2 then 'محاسب' end, case when d >= 2 then at end
from bench_people p, generate_series(0, 120) d, generate_series(1, 2) n,
  lateral (select now() - d * interval '1 day' as at) a;

-- ملف من موظف لكل تاجر كل عشرة أيام
insert into shipment_uploads (merchant_id, name, headers, columns, created_at, user_id, user_name, branch_id, counts)
select m.id, 'ملف.xlsx', '["الهاتف"]', '{}', now() - d * interval '10 days' - m.id * interval '1 minute', p.store, 'موظف', m.branch_id,
  '{"rows": 20, "ready": 0, "doubtful": 0, "refused": 0, "created": 20}'
from merchants m join bench_people p using (branch_id), generate_series(0, 8) d where m.id <= 10000;

-- تغطية قديمة لكل محاسب، ولعُشرهم تغطية الآن
insert into branch_covers (user_id, role, branch_id, starts_on, ends_on, reason, given_by, given_by_name)
select p.cashier2, 'accountant', 1 + p.branch_id % 500, d.day, d.day + 6, 'إجازة', a.id, a.full_name
from bench_people p, bench_admin a, lateral (select (now() - n * interval '30 days')::date as day
  from generate_series(case when p.branch_id % 10 = 0 then 0 else 1 end, 6) n) d;

-- مليون سطر في سجل التغييرات، أكثرها على شحنات
insert into audit_log (at, actor_id, actor_name, action, entity_id, entity_label, branch_id, before, after, ip)
select now() - i * interval '5 seconds', p.manager, 'مدير الفرع',
  (array['shipment.phone_revealed', 'courier.assigned', 'merchant.updated', 'user.updated', 'cash.courier_closed',
    'payout.paid', 'expense.approved', 'trip.closed'])[1 + i % 8],
  s.number, s.number, p.branch_id, '{"address": "قديم"}', jsonb_build_object('address', 'جديد', 'fee', i % 9000), '10.0.0.1'
from generate_series(1, 1000000) i join bench_people p on p.branch_id = 1 + i % 500
join shipments s on s.id = 1 + i % 900000;

-- بحثان محفوظان لكل مدير
insert into saved_searches (user_id, name, filters)
select manager, 'بحث ' || n, '{"status": "at_warehouse"}' from bench_people, generate_series(1, 2) n;
