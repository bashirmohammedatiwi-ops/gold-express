-- شركة بحجم الهدف: 500 فرع، و50 موظفاً و20 تاجراً لكل فرع
insert into regions (name) select 'إقليم ' || i from generate_series(1, 20) i;
insert into branches (code, name, governorate, region_id)
select 'B' || i, 'فرع ' || i, g.codes[1 + i % 19], 1 + i % 20
from generate_series(1, coalesce(nullif(current_setting('bench.branches', true), '')::int, 500)) i,
  (select array['baghdad', 'basra', 'nineveh', 'erbil', 'sulaymaniyah', 'duhok', 'halabja', 'kirkuk',
    'najaf', 'karbala', 'babil', 'anbar', 'diyala', 'salahaddin', 'wasit', 'maysan', 'dhiqar',
    'muthanna', 'qadisiyah'] as codes) g;
insert into branch_ownerships (branch_id, party_id, starts_at)
select b.id, p.id, '2024-01-01' from branches b, parties p;

insert into users (full_name, phone, must_change_password, role, scope, branch_id, employer_id)
select 'موظف ' || b.id || ' ' || i, '077' || lpad((b.id * 100 + i)::text, 8, '0'), false,
  case when i = 1 then 'branch_manager' when i <= 3 then 'accountant' when i <= 6 then 'operations' when i <= 10 then 'support'
    else 'courier' end, 'branch', b.id, p.id
from branches b, generate_series(1, 50) i, parties p;
insert into users (full_name, phone, must_change_password, role, scope, employer_id)
select n.name, n.phone, false, n.role, 'company', p.id
from parties p, (values ('المدير العام', '07700000001', 'hq_admin'),
  ('محاسب الإدارة', '07700000008', 'accountant')) n (name, phone, role);
insert into users (full_name, phone, must_change_password, role, scope, region_id, employer_id)
select 'مدير الإقليم', '07700000002', false, 'region_manager', 'region', min(r.id), min(p.id)
from regions r, parties p;

insert into areas (governorate, name, is_center, branch_id)
select b.governorate, 'منطقة ' || b.id || ' ' || i, i <= 3, b.id
from branches b, generate_series(1, 6) i;
insert into prices (governorate, is_center, fee, effective_from)
select g, c, case when c then 5000 else 6000 end, '2024-01-01'
from (select distinct governorate g from branches) x, (values (true), (false)) z (c);
insert into price_floors (kind, governorate, is_center, min_fee)
select 'delivery', g, c, 4000
from (select distinct governorate g from branches) x, (values (true), (false)) z (c);
insert into fee_shares (is_center, destination_share, effective_from)
values (true, 3000, '2024-01-01'), (false, 4000, '2024-01-01');

insert into merchants (name, phone, branch_id)
select 'تاجر ' || b.id || ' ' || i, '078' || lpad((b.id * 100 + i)::text, 8, '0'), b.id
from branches b, generate_series(1, 20) i;
insert into stores (merchant_id, name, branch_id)
select id, 'المتجر الأول', branch_id from merchants where id % 5 = 0;

-- لكل عاشر تاجر اتفاق سارٍ
with proposed as (
  insert into agreements (merchant_id, status, starts_at, reason, prepared_by, prepared_by_name,
    decided_by, decided_by_name, decided_at)
  select m.id, 'agreed', '2024-06-01', 'حجم كبير', u.id, u.full_name, admin.id, admin.full_name, '2024-06-01'
  from merchants m
  join lateral (
    select * from users where users.branch_id = m.branch_id and role = 'branch_manager' limit 1
  ) u on true
  join users admin on admin.role = 'hq_admin'
  where m.id % 10 = 0
  returning id
)
insert into agreement_rates (agreement_id, governorate, is_center, fee)
select id, g, true, 4500 from proposed, (select distinct governorate g from branches) x;
analyze;
