-- عمل الفروع الذي ينتج عن الشحنات الوهمية: مناطق المندوبين وأيامهم، ورحلات ما هو في الطريق.
-- يُستدعى مرة بعد إنشاء كل الأيام

-- لكل مندوب ثلث مناطق فرعه تقريباً
insert into courier_areas (courier_id, area_id)
select c.id, a.id
from (select id, branch_id, row_number() over (partition by branch_id order by id) as n
  from users where role = 'courier') c
join (select id, branch_id, row_number() over (partition by branch_id order by id) as n
  from areas where is_active) a on a.branch_id = c.branch_id and a.n % 3 = c.n % 3;

-- رحلة لكل فرعين وسائق في اليوم. الوجهة الأولى فقط، فلا رحلات تمر بفرع ثالث
insert into trips (from_branch_id, to_branch_id, driver_id, driver_name, vehicle, status,
  expected_at, opened_by, created_at, left_at)
select s.current_branch_id, s.next_branch_id, min(s.holder_user_id::text)::uuid, '', 'شاحنة',
  'on_road', min(s.status_changed_at) + interval '12 hours', o.id,
  min(s.status_changed_at) - interval '1 hour', max(s.status_changed_at)
from shipments s
join lateral (
  select id from users where branch_id = s.current_branch_id and role = 'operations' limit 1
) o on true
where s.status = 'in_transit'
group by s.current_branch_id, s.next_branch_id, o.id, s.status_changed_at::date;
update trips t set driver_name = u.full_name from users u where u.id = t.driver_id;
insert into trip_shipments (trip_id, shipment_id, loaded_at)
select t.id, s.id, s.status_changed_at
from trips t join shipments s on s.status = 'in_transit'
  and s.current_branch_id = t.from_branch_id and s.next_branch_id = t.to_branch_id
  and s.status_changed_at::date = t.left_at::date;
update shipments s set holder_user_id = t.driver_id, holder_name = t.driver_name, trip_id = t.id
from trip_shipments l join trips t on t.id = l.trip_id where l.shipment_id = s.id;

-- يوم أمس أُقفل بحضور المحاسب، واليوم بدأه أكثر المندوبين
insert into courier_days (courier_id, branch_id, day, started_at, accepted_at, accepted_count,
  accepted_amount, closed_at, witness_id, witness_name, kept_count, kept_value)
select u.id, u.branch_id, d.day, d.day::timestamp at time zone 'Asia/Baghdad' + interval '8 hours',
  list.at, list.n, list.amount, closing.at, w.id, w.full_name, kept.n, kept.value
from users u
cross join (values ((now() at time zone 'Asia/Baghdad')::date - 1, true),
  ((now() at time zone 'Asia/Baghdad')::date, false)) d (day, is_past)
cross join lateral (
  select count(*)::int as n, coalesce(sum(s.cod_amount), 0) as amount, max(s.listed_at) as at
  from shipments s where s.courier_id = u.id and s.listed_at is not null
    and (s.listed_at at time zone 'Asia/Baghdad')::date = d.day
) list
left join lateral (
  select (d.day::timestamp + interval '21 hours') at time zone 'Asia/Baghdad' as at where d.is_past
) closing on true
left join lateral (
  select id, full_name from users where d.is_past and branch_id = u.branch_id
    and role = 'accountant' limit 1
) w on true
left join lateral (
  select count(*)::int as n, coalesce(sum(s.cod_amount), 0) as value from shipments s
  where d.is_past and s.holder_user_id = u.id and s.kept_at < closing.at
) kept on d.is_past
where u.role = 'courier' and list.n > 0 and (d.is_past or list.n % 5 > 0)
  and (not d.is_past or w.id is not null);
analyze trips, trip_shipments, courier_days, courier_areas;
