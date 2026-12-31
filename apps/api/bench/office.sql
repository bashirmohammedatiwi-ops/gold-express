-- ما تكتبه المكاتب والتجار في سنة ولا يأتي من الشحنات نفسها: تحميل على موظف، وبضاعة صارت لنا،
-- وبلاغ من الطريق، وملصقات جاهزة، وأكياس، وإجازات، ودفع قبل الموعد. المفتوح منها قليل كما في الواقع
create temp table office_staff as
select branch_id, min(id::text) filter (where role = 'branch_manager')::uuid as manager,
  min(id::text) filter (where role = 'support')::uuid as support
from users where branch_id is not null group by 1;
create temp table office_boss as
select min(id::text)::uuid as id from users where role = 'hq_admin' and is_active;

-- ثلاثون بلاغاً في اليوم من كل الشركة، وما في آخر ساعتين ينتظر
insert into courier_reports (request_id, kind, courier_id, courier_name, branch_id, happened_at, received_at,
  answer, answered_at, answered_by, answered_by_name)
select gen_random_uuid(), (array['danger', 'vehicle', 'cash', 'vehicle'])[1 + n % 4], u.id, u.full_name, u.branch_id,
  t.at, t.at, case when t.old then 'وصلنا، نتصل بك' end, case when t.old then t.at + interval '10 minutes' end,
  case when t.old then s.manager end, case when t.old then 'مدير' end
from (select id, full_name, branch_id, row_number() over (order by id) - 1 as n from users
    where role = 'courier' and branch_id is not null) u
join office_staff s using (branch_id), generate_series(0, 11000 / greatest(1, (select count(*) from users
    where role = 'courier')) + 1) g(again),
  lateral (select now() - random() * interval '365 days' as at) a,
  lateral (select a.at, a.at < now() - interval '2 hours' as old) t
limit 11000;

-- عشرون ألف تحميل، على أصحاب قضايا أُغلقت
insert into charges (case_id, user_id, user_name, branch_id, is_private, ground, reason, stage, value, amount,
  instalment, paid, decide_by, created_at, opened_by, opened_by_name, owed_at)
select c.id, c.held_by_id, c.held_by_name, c.branch_id, false, 'gross_negligence', 'ترك الطرد بلا قفل',
  st.stage, 50000, 50000, 10000, case when st.stage = 'settled' then 50000 else 0 end,
  c.created_at + interval '10 days', c.created_at, s.manager, 'مدير',
  case when st.stage in ('instalments', 'settled') then c.created_at end
from (select *, row_number() over (order by id desc) as n from cases
    where held_by_id is not null and branch_id is not null order by id desc limit 20000) c
join office_staff s using (branch_id),
  lateral (select case when c.n <= 300 then 'decision' when c.n <= 2000 then 'instalments' else 'settled' end) st(stage)
on conflict do nothing;

-- ما عوّضنا عنه تاجره صار لنا: عشرة آلاف، وألف منها في المخازن
insert into company_goods (kind, status, shipment_id, merchant_id, merchant_name, branch_id, cost, case_id,
  compensation_id, created_at, arrive_by, held_at_id, stored_at, ended_at)
select 'damaged', case when c.n <= 200 then 'awaited' when c.n <= 1200 then 'stored' else 'sold' end,
  c.shipment_id, c.merchant_id, c.merchant_name, c.branch_id, 50000, c.case_id, c.id, c.created_at,
  c.created_at + interval '7 days', case when c.n > 200 then c.branch_id end,
  case when c.n > 200 then c.created_at end, case when c.n > 1200 then c.created_at + interval '20 days' end
from (select *, row_number() over (order by id desc) as n from compensations
    where shipment_id is not null and status = 'paid' order by id desc limit 10000) c
on conflict do nothing;

-- لكل من ألف تاجر مئة ملصق جاهز في كل أسبوع من شهرين، وآخر دفعة لم تُستعمل
insert into merchant_blank_labels (number, batch, merchant_id, issued_by, created_at, used_at)
select (9000000000 + row_number() over ())::text, b.batch, m.merchant_id, m.id, b.at,
  case when b.week > 0 then b.at + interval '1 day' end
from (select id, merchant_id from merchant_members where job = 'owner' order by id limit 1000) m
cross join lateral (select gen_random_uuid() as batch, w as week, now() - w * interval '7 days' as at
  from generate_series(0, 8) w where m.id is not null) b
cross join generate_series(1, 100);

-- كيسان في اليوم لكل فرع في شهر
insert into bags (code, from_branch_id, to_branch_id, status, opened_by, created_at)
select 'K' || b.id || '-' || d, b.id, case when b.id = 1 then 2 else 1 end,
  case when d < 2 then 'open' else 'opened' end, s.manager, now() - d * interval '12 hours'
from branches b join office_staff s on s.branch_id = b.id, generate_series(0, 59) d;

insert into courier_leaves (courier_id, from_day, to_day, note)
select id, current_date - 5 + (row_number() over (order by id) % 30)::int,
  current_date - 3 + (row_number() over (order by id) % 30)::int, 'سفر'
from users where role = 'courier' and is_active order by id limit 1500;

insert into official_fees (name, kind, value, starts_on, ends_on)
select 'رسم ' || n, 'percent', 1, current_date - n * 60, case when n > 1 then current_date - n * 60 + 50 end
from generate_series(1, 12) n;

insert into early_pays (merchant_id, status, ceiling, requested_by, requested_by_name, created_at, starts_at,
  decided_by, decided_by_name, decided_at)
select m.id, 'active', 5000000, s.manager, 'مدير', now() - interval '40 days', now() - interval '39 days',
  b.id, 'الإدارة', now() - interval '39 days'
from (select * from merchants where is_active and phone <> '07999999999' order by id limit 800) m
join office_staff s using (branch_id), office_boss b;

-- outside تترك الشحنة في مخزننا وهي في قائمة الشركة. هذه بعهدتها فعلاً من مخزن واحد، وقرر تجارها إرجاعها
update shipments s set status = 'out_for_delivery', direction = 'return', current_branch_id = 100,
  station_id = null, holder_type = 'carrier', holder_user_id = null, holder_name = m.name,
  courier_id = null, courier_name = null, carrier_id = p.carrier_id, carrier_name = m.name,
  went_out_at = now() - interval '3 days', return_decided_at = now() - interval '1 day'
from (select p.shipment_id, p.carrier_id, row_number() over (partition by p.carrier_id order by p.id desc) as n
    from carrier_parcels p join shipments s on s.id = p.shipment_id
    where p.status = 'held' and s.status = 'at_warehouse' and s.number ~ '^[0-9]') p
join merchants m on m.id = p.carrier_id
where s.id = p.shipment_id and p.n <= 3000;
insert into carrier_statuses (carrier_id, code, meaning)
select merchant_id, 'returned', 'returned' from carriers
on conflict (carrier_id, code) do update set meaning = excluded.meaning;
