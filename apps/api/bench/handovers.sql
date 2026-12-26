-- كشف استلام لكل تاجر في كل يوم، وكشف راجع لكل ما عاد إليه، وطلب مندوب مع كل استلام
create temp table bench_taken as
select kind, s.merchant_id, s.store_id, s.origin_branch_id as branch_id, s.created_at::date as day, array_agg(s.id) as ids
from shipments s, lateral (values ('pickup', true), ('return', s.status = 'returned')) k (kind, is_in)
where is_in group by 1, 2, 3, 4, 5;
create temp table bench_couriers as
select branch_id, min(id::text)::uuid as id from users where role = 'courier' group by branch_id;
create temp table bench_files as
select row_number() over (order by day) as n, t.*, c.id as courier_id from bench_taken t join bench_couriers c using (branch_id);

insert into handovers (id, kind, merchant_id, store_id, branch_id, status, courier_id, courier_name,
  opened_by, opened_by_name, created_at, sent_at, ended_at, confirmed_by_name)
overriding system value
select n, kind, merchant_id, store_id, branch_id, 'done', courier_id, 'مندوب', courier_id, 'مندوب',
  day + interval '10 hours', day + interval '11 hours', day + interval '11 hours', 'تاجر'
from bench_files;
insert into handover_items (handover_id, shipment_id, created_at, is_open)
select n, unnest(ids), day + interval '10 hours', false from bench_files;
insert into pickups (request_id, merchant_id, store_id, branch_id, day, part, due_at, status, created_at,
  asked_by, asked_by_name, courier_id, courier_name, ended_at, handover_id)
select gen_random_uuid(), merchant_id, store_id, branch_id, day, 'morning', day + interval '12 hours', 'done',
  day, courier_id, 'موظف', courier_id, 'مندوب', day + interval '11 hours', n
from bench_files where kind = 'pickup';

-- وما يجري الآن: طلب مفتوح لنصف التجار، وراجع في الطريق إلى واحد من عشرة
insert into pickups (request_id, merchant_id, branch_id, day, part, due_at, asked_by, asked_by_name)
select gen_random_uuid(), m.id, m.branch_id, current_date, 'morning',
  now() + (m.id % 9 - 3) * interval '1 hour', c.id, 'موظف'
from merchants m join bench_couriers c using (branch_id) where m.id % 2 = 0;
select setval(pg_get_serial_sequence('handovers', 'id'), (select max(id) from handovers));
insert into handovers (kind, merchant_id, branch_id, status, courier_id, courier_name, opened_by, opened_by_name, sent_at)
select 'return', m.id, m.branch_id, 'confirming', c.id, 'مندوب', c.id, 'مندوب', now() - (m.id % 40) * interval '1 hour'
from merchants m join bench_couriers c using (branch_id) where m.id % 10 = 1;
