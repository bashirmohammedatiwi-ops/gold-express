-- من هم خارج الشركة: تجار يدخلون بوابتهم، وثلاث شركات توصيل بكشوفها، والرسائل والإشعارات
-- لكل تاجر صاحب حساب يدخل. الكلمة لا تُستعمل: القياس يفتح جلسته بنفسه
insert into merchant_people (phone, password_hash) select phone, 'none' from merchants;
insert into merchant_members (merchant_id, person_id, full_name, phone, job, powers, all_stores, discount_per_shipment,
  discount_per_day, joined_at)
select m.id, p.id, m.name, m.phone, 'owner', '{fee.read,amount.approve,claims.open,exports.download,money.use,team.manage}',
  true, 0, 0, now()
from merchants m join merchant_people p using (phone)
where not exists (select from merchant_members o where o.merchant_id = m.id and o.job = 'owner');
update merchant_members o set person_id = p.id, joined_at = now()
from merchant_people p where p.phone = o.phone and o.person_id is null;
insert into merchant_goods (merchant_id, name, price)
select m.id, 'مادة ' || n, 10000 + n from merchants m, generate_series(1, 2000) n where m.phone = '07999999999';

insert into module_switches (module, enabled) values ('carriers', true) on conflict do nothing;
-- شركات التوصيل: الأولى تعمل من بوابتها، وانتهت عندها 200 ألف شحنة، ومعها 20 ألفاً
insert into merchants (name, phone, branch_id) select 'شركة توصيل ' || n, '0790000000' || n, 1 from generate_series(1, 3) n;
create temp table bench_carriers as
select m.id, row_number() over (order by m.id) as n, a.id as admin from merchants m, (select id from users where role = 'hq_admin' limit 1) a
where m.phone like '0790000000_';
insert into carriers (merchant_id, link, debt_ceiling, started_at, created_by) select id, 'portal', 1000000000, now(), admin from bench_carriers;
insert into carrier_prices (carrier_id, governorate, center_fee, edge_fee, return_fee, is_routed)
select c.id, g.code, 4000, 5000, 1000, false from bench_carriers c, (select distinct governorate as code from branches) g;
insert into carrier_users (carrier_id, full_name, phone, job, password_hash, added_by_name, joined_at)
select id, 'مدير الشركة', '0791000000' || n, 'manager', 'none', 'إدارة', now() from bench_carriers;
insert into carrier_batches (carrier_id, branch_id, status, opened_by, opened_by_name, created_at, given_at)
select c.id, 1 + d % 500, 'given', c.admin, 'إدارة', now() - d * interval '1 day', now() - d * interval '1 day'
from bench_carriers c, generate_series(0, 60) d;
create temp table bench_parcels as
select s.*, c.id as carrier, (select min(id) from carrier_batches b where b.carrier_id = c.id) as batch
from bench_carriers c, (values (true), (false)) k (is_over)
cross join lateral (select id, number, origin_branch_id, status, created_at, status_changed_at, cod_amount, k.is_over
  from shipments where created_at > now() - interval '55 days' and id % 4 = c.n
    and k.is_over = (status in ('delivered', 'returned'))
  order by id limit case when c.n = 1 then 200000 else 20000 end / case when k.is_over then 1 else 10 end) s;
insert into carrier_parcels (batch_id, carrier_id, shipment_id, branch_id, status, number, fee, return_fee, created_at, confirmed_at,
  confirmed_by_name, last_code, heard_at, ended_at)
select batch, carrier, id, origin_branch_id, case when is_over then 'ended' else 'held' end, 'C' || number, 4000, 1000, created_at, created_at,
  'الشركة', case when status = 'delivered' then 'delivered' when status = 'returned' then 'returned' else 'received' end, now(),
  case when is_over then status_changed_at end from bench_parcels;
insert into carrier_settlements (carrier_id, created_at, they_owe, we_owe, way, reference, by_id, by_name, deliveries, waited_hours)
select c.id, now() - d * interval '3 days', 90000000, 0, 'transfer', 'ح-' || d, c.admin, 'إدارة', 3000, 40
from bench_carriers c, generate_series(1, 18) d;
insert into carrier_lines (created_at, carrier_id, shipment_id, branch_id, kind, cash, fee, amount, settlement_id)
select p.status_changed_at, p.carrier, p.id, p.origin_branch_id, 'delivery', p.cod_amount, 4000, p.cod_amount - 4000,
  (select min(s.id) from carrier_settlements s where s.carrier_id = p.carrier and s.created_at > p.status_changed_at)
from bench_parcels p where p.is_over and p.status = 'delivered';
-- كشف كل ثلاثة أيام، وآخره شهر كامل بعشرين ألف سطر
insert into carrier_reconciliations (request_id, carrier_id, from_day, to_day, covers, source, by_name, created_at, compared_at,
  matched, different, missing_here, missing_there, our_cash, our_fee, their_cash, their_fee)
select gen_random_uuid(), c.id, now()::date - d * 3 - 3, now()::date - d * 3, 'ended', 'file', 'إدارة', now() - d * interval '3 days',
  now() - d * interval '3 days', 19000, 700, 150, 150, 1000000, 100000, 1000000, 100000
from bench_carriers c, generate_series(30, 0, -1) d;
insert into carrier_reconciliation_rows (reconciliation_id, carrier_id, line, parcel_id, is_ours, number, their_number, said_state,
  said_cash, said_fee, our_state, our_cash, our_fee, outcome, differs, reasons)
select r.id, r.carrier_id, p.n, p.id, true, p.number, p.number, 'delivered', 25000, 2500, 'delivered', 25000, 2500,
  case when p.n % 27 = 0 then 'different' else 'matched' end, case when p.n % 27 = 0 then '{amount}'::text[] else '{}' end,
  case when p.n % 27 = 0 then '{other_amount}'::text[] else '{}' end
from (select max(id) as id, carrier_id from carrier_reconciliations group by carrier_id) r
cross join lateral (select id, number, row_number() over (order by id) as n from carrier_parcels where carrier_id = r.carrier_id
  order by id limit 20000) p;

-- رسالة لكل شحنة في آخر 30 يوماً، وفاشلة واحدة من كل 200. ومجموع أيامها، وإعلان كل أسبوع
insert into phone_messages (moment, shipment_id, branch_id, phone, text, parts, day, status, reason, attempts, sent_at, created_at)
select 'out', id, origin_branch_id, recipient_phone, 'طلبك مع المندوب اليوم', 2, created_at::date,
  case when id % 200 = 0 then 'failed' else 'sent' end, case when id % 200 = 0 then 'number' end, 1, created_at, created_at
from shipments where created_at > now() - interval '30 days' and merchant_name <> 'التاجر الكبير' order by id;
insert into message_days (day, branch_id, sent, parts) select day, branch_id, count(*), sum(parts) from phone_messages group by 1, 2;
insert into message_stops (phone, by) select '0779' || lpad(n::text, 7, '0'), 'customer' from generate_series(1, 20000) n;
insert into announcements (title, text, audience, by_phone, status, prepared_by, prepared_by_name, prepared_at, decided_by, decided_by_name,
  decided_at, merchants, people, phones)
select 'إعلان ' || n, 'دوام العيد', 'all', false, 'approved', a.id, 'محاسب الإدارة', now() - n * interval '7 days', b.id, 'المدير العام',
  now() - n * interval '7 days', 10000, 10000, 0
from generate_series(1, 100) n, (select id from users where role = 'accountant' and branch_id is null limit 1) a,
  (select id from users where role = 'hq_admin' limit 1) b;

-- إشعارات شهرين لصاحب كل حساب ولكل مندوب، وللتاجر الكبير 20 ألفاً
insert into notices (member_id, merchant_id, kind, about, data, at, read_at)
select o.id, o.merchant_id, 'announcement', n::text, '{"title": "إعلان", "text": "دوام العيد"}', now() - n * interval '1 minute', 
  case when n > 3 then now() end
from merchant_members o cross join lateral generate_series(1, case when o.phone = '07999999999' then 20000 else 40 end) n where o.job = 'owner';
insert into notices (user_id, kind, about, data, at, read_at)
select u.id, 'announcement', n::text, '{"title": "إعلان", "text": "دوام العيد"}', now() - n * interval '1 day', case when n > 3 then now() end
from users u, generate_series(1, 40) n where u.role = 'courier';
