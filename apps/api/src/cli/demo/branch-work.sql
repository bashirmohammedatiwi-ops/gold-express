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

-- يوم أمس أُقفل بحضور المحاسب، واليوم بدأه أكثر المندوبين.
-- وقبل أن يخرج أحد اليوم يبقى أمس مفتوحاً لمن معه شحنات، فلا تفرغ شاشة الإقفال ليلاً
with days as (
  select day, day = today - 1 as is_past,
    (day::timestamp + interval '8 hours') at time zone 'Asia/Baghdad' as opened,
    (day::timestamp + interval '21 hours') at time zone 'Asia/Baghdad' as closed
  from (values ((now() at time zone 'Asia/Baghdad')::date)) now (today),
    lateral (values (today - 1), (today)) d (day)
), lists as (
  select courier_id, (listed_at at time zone 'Asia/Baghdad')::date as day,
    count(*)::int as n, sum(cod_amount) as amount, max(listed_at) as at
  from shipments
  where listed_at is not null and courier_id is not null
  group by 1, 2
), kept as (
  select s.holder_user_id as courier_id, count(*)::int as n, sum(s.cod_amount) as value
  from shipments s join days d on d.is_past and s.kept_at < d.closed
  where s.holder_user_id is not null
  group by 1
), pending as (
  -- واحد في كل فرع. والبقية ينتظرون عد نقدهم
  select distinct on (u.branch_id) k.courier_id
  from kept k join users u on u.id = k.courier_id
  where not exists (select 1 from lists l join days d on d.day = l.day and not d.is_past)
  order by u.branch_id, k.courier_id
), witnesses as (
  select distinct on (branch_id) branch_id, id, full_name
  from users where role = 'accountant' order by branch_id, id
)
insert into courier_days (courier_id, branch_id, day, started_at, accepted_at, accepted_count,
  accepted_amount, closed_at, witness_id, witness_name, kept_count, kept_value)
select u.id, u.branch_id, d.day, d.opened, l.at, l.n, l.amount,
  case when e.ended then d.closed end,
  case when e.ended then w.id end, case when e.ended then w.full_name end,
  case when e.ended then coalesce(k.n, 0) end, case when e.ended then coalesce(k.value, 0) end
from days d
join lists l on l.day = d.day
join users u on u.id = l.courier_id and u.role = 'courier'
left join witnesses w on w.branch_id = u.branch_id
left join kept k on k.courier_id = u.id
cross join lateral (
  select d.is_past and u.id not in (select courier_id from pending) as ended
) e
where case when d.is_past then w.id is not null else l.n % 5 > 0 end;
-- ما مع هؤلاء لم يُمسح بعد
update shipments s set kept_at = null
from courier_days d
where d.courier_id = s.holder_user_id and d.closed_at is null and s.kept_at is not null
  and d.day < (now() at time zone 'Asia/Baghdad')::date;
analyze trips, trip_shipments, courier_days, courier_areas;
