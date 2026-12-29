-- شحنات وهمية أُنشئت في يوم واحد. لكل شحنة خطة حياة كاملة، ثم يُؤخذ منها ما حدث حتى الآن،
-- فتظهر الشحنات المفتوحة والمتأخرة والمسلّمة من نفسها، ومعها أحداثها وأرقام الأيام متطابقة.
-- المتغير :day هو اليوم بتوقيت بغداد. والأرقام جاهزة في demo_numbers، رقم لكل شحنة.
create temp table demo_people on commit drop as
  select u.branch_id, u.role, u.id, u.full_name,
    row_number() over (partition by u.branch_id, u.role order by u.id) - 1 as n,
    count(*) over (partition by u.branch_id, u.role) as of_role
  from users u where u.role in ('courier', 'operations', 'support') and u.branch_id is not null;
create temp table demo_areas on commit drop as
  select a.*, row_number() over (order by a.id) - 1 as n,
    row_number() over (partition by a.branch_id order by a.id) - 1 as n_in_branch
  from areas a where a.is_active;
create temp table demo_senders on commit drop as
  select row_number() over (order by m.id, s.id) - 1 as n,
    m.id as merchant_id, m.name as merchant_name, m.price_list_id, m.allow_open,
    s.id as store_id, s.name as store_name, b.id as branch_id, b.areas_here,
    (select count(*) from demo_areas) as areas_total
  from merchants m left join stores s on s.merchant_id = m.id and s.is_active
  join (select branch_id as id, count(*) as areas_here from demo_areas group by 1) b
    on b.id = coalesce(s.branch_id, m.branch_id)
  where m.is_active;
-- تاجر توقف عن الإرسال قبل أيام، وما كان سيرسله أرسله غيره. يظهر في «التجار المتوقفون»
update demo_senders d set merchant_id = o.merchant_id, merchant_name = o.merchant_name,
  price_list_id = o.price_list_id, allow_open = o.allow_open, store_id = o.store_id,
  store_name = o.store_name, branch_id = o.branch_id, areas_here = o.areas_here
from demo_senders o
where o.n = 0 and :day::date > (now() at time zone 'Asia/Baghdad')::date - 7
  and d.merchant_id = (select max(merchant_id) from demo_senders);
create index on demo_areas (branch_id, n_in_branch);
create index on demo_areas (n);
analyze demo_people;
analyze demo_areas;
analyze demo_senders;

create temp table demo_plan on commit drop as
with dice as materialized (
  select number, position,
    (:day::date + interval '8 hours' + position * interval '8 hours' / count(*) over ())
      at time zone 'Asia/Baghdad' as created_at,
    (random() * 1e9)::bigint as any_sender, (random() * 1e9)::bigint as any_area,
    (random() * 1e9)::bigint as any_courier, (random() * 1e9)::bigint as any_reason,
    random() < 0.5 as is_local, random() as ending, random() < 0.2 as needs_second,
    random() < 0.004 as is_stuck, random() as pace, random() as size
  from demo_numbers
), placed as (
  select d.*, s.merchant_id, s.merchant_name, s.store_id, s.store_name, s.price_list_id,
    s.allow_open, s.branch_id as origin, a.id as area_id, a.governorate, a.is_center,
    a.name as area_name, a.branch_id as destination,
    date_trunc('day', d.created_at at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad'
      + case when a.branch_id = s.branch_id then interval '1 day' else interval '2 days' end
      + interval '9 hours' + d.pace * interval '2 hours' as out_at
  from dice d
  join demo_senders s on s.n = d.any_sender % (select count(*) from demo_senders)
  cross join lateral (
    select x.* from demo_areas x where d.is_local
      and x.branch_id = s.branch_id and x.n_in_branch = d.any_area % s.areas_here
    union all
    select x.* from demo_areas x where x.n = d.any_area % s.areas_total
    limit 1
  ) a
), priced as (
  select p.*,
    price.fee, price.source as fee_source, price.agreement_id, share.destination_share,
    case when p.ending < 0.84 then 'delivered' when p.ending < 0.97 then 'returned'
      when p.ending < 0.99 then 'cancelled' else 'lost' end as fate
  from placed p
  cross join lateral price_for(p.merchant_id, p.store_id, p.price_list_id, p.origin, p.area_id,
    p.created_at) price
  cross join lateral (
    select f.destination_share from fee_shares f
    where f.is_center = p.is_center and f.branch_id is null and f.effective_from <= p.created_at
    order by f.effective_from desc limit 1
  ) share
)
-- الرقم الداخلي يتبع وقت الإنشاء، لأن القوائم ترتب به
select nextval(pg_get_serial_sequence('shipments', 'id')) as id, p.*
from (select * from priced order by position) p;
analyze demo_plan;

create temp table demo_events on commit drop as
select p.id as shipment_id, e.*,
  who.id as actor_id, who.full_name as actor_name
from demo_plan p
cross join lateral (values
  (1, 'create', 'new', 'forward', p.origin, 'operations', p.created_at, true),
  (2, 'cancel', 'cancelled', 'forward', p.origin, 'operations',
    p.created_at + interval '1 hour', p.fate = 'cancelled'),
  (3, 'pick_up', 'picked_up', 'forward', p.origin, 'courier',
    p.created_at + interval '2 hours', p.fate <> 'cancelled'),
  (4, 'warehouse_in', 'at_warehouse', 'forward', p.origin, 'operations',
    p.created_at + interval '4 hours', p.fate <> 'cancelled'),
  (5, 'load_transfer', 'in_transit', 'forward', p.origin, 'courier',
    p.out_at - interval '1 day', p.fate <> 'cancelled' and p.origin <> p.destination),
  (6, 'arrive', 'at_warehouse', 'forward', p.destination, 'operations',
    -- بعضها يصل مساءً وبعضها فجراً، ففي كل ساعة رحلة في الطريق
    p.out_at - interval '1 hour' - p.size * interval '13 hours',
    p.fate <> 'cancelled' and p.origin <> p.destination),
  (7, 'declare_lost', 'lost', 'forward', p.destination, 'support',
    p.out_at + interval '3 days', p.fate = 'lost'),
  (8, 'go_out', 'out_for_delivery', 'forward', p.destination, 'courier',
    p.out_at, p.fate in ('delivered', 'returned')),
  (9, 'fail_attempt', 'out_for_delivery', 'forward', p.destination, 'courier',
    p.out_at + p.size * interval '7 hours',
    p.fate = 'returned' or (p.fate = 'delivered' and p.needs_second)),
  (10, 'back_to_warehouse', 'at_warehouse', 'forward', p.destination, 'operations',
    p.out_at + interval '10 hours', p.fate = 'returned'),
  -- ما لم يُسلَّم يبيت مع المندوب ويدخل قائمته في اليوم التالي
  (11, 'start_visit', 'out_for_delivery', 'forward', p.destination, 'courier',
    p.out_at + interval '1 day', p.fate = 'delivered' and p.needs_second),
  (12, 'deliver', 'delivered', 'forward', p.destination, 'courier',
    p.out_at + p.size * interval '7 hours'
      + case when p.needs_second then interval '1 day' else interval '0' end,
    p.fate = 'delivered'),
  (13, 'confirm_return', 'at_warehouse', 'return', p.destination, 'support',
    p.out_at + interval '1 day', p.fate = 'returned'),
  (14, 'load_transfer', 'in_transit', 'return', p.destination, 'courier',
    p.out_at + interval '1 day 4 hours', p.fate = 'returned' and p.origin <> p.destination),
  (15, 'arrive', 'at_warehouse', 'return', p.origin, 'operations',
    p.out_at + interval '1 day 12 hours', p.fate = 'returned' and p.origin <> p.destination),
  (16, 'return_to_merchant', 'returned', 'return', p.origin, 'courier',
    p.out_at + interval '2 days 2 hours', p.fate = 'returned')
) e (step, type, status, direction, branch_id, role, at, happens)
join demo_people who on who.branch_id = e.branch_id and who.role = e.role
  and who.n = p.any_courier % who.of_role
where e.happens and e.at <= now() and not (p.is_stuck and e.step > 4);
create index on demo_events (shipment_id, step);
analyze demo_events;

insert into shipments (id, number, tracking_token, merchant_id, merchant_name, store_id, store_name,
  recipient_name, recipient_phone, governorate, area_id, address, cod_amount, declared_value,
  pieces, allow_open, fee, fee_source, agreement_id, price_list_id, destination_share,
  status, direction, origin_branch_id, destination_branch_id, current_branch_id, next_branch_id,
  holder_type, holder_user_id, holder_name, courier_id, courier_name, attempts, went_out_at,
  listed_at, kept_at,
  attempt_failed_at, address_failed_at, failure_reason, reason_id, reason_text, created_at,
  status_changed_at)
overriding system value
select p.id, p.number, replace(gen_random_uuid()::text, '-', ''),
  p.merchant_id, p.merchant_name, p.store_id, p.store_name,
  (array['أم علي', 'أبو حسين', 'سيف', 'رنا', 'محمد', 'هبة'])[1 + p.any_reason % 6],
  -- قليل من الزبائن يطلب من المتجر نفسه مرة ثانية، فيظهر في «الوصولات المكررة»
  '0781' || lpad((case when p.any_reason % 20 = 0 then p.merchant_id * 1000 + p.area_id
    else p.any_area end % 10000000)::text, 7, '0'), p.governorate, p.area_id,
  p.area_name || '، شارع ' || 1 + p.any_reason % 40, 10000 + (p.size * 160)::int * 1000,
  case when p.size > 0.5 then 10000 + (p.size * 150)::int * 1000 end,
  1 + (p.any_reason % 3)::int, p.allow_open, p.fee, p.fee_source, p.agreement_id, p.price_list_id,
  p.destination_share, last.status, last.direction, p.origin, p.destination, last.branch_id,
  case when last.status = 'in_transit' then
    case last.direction when 'forward' then p.destination else p.origin end end,
  case last.status when 'new' then 'merchant' when 'cancelled' then 'merchant'
    when 'returned' then 'merchant' when 'at_warehouse' then 'branch' when 'delivered' then 'customer'
    when 'lost' then 'none' else 'courier' end,
  case when last.status in ('picked_up', 'in_transit', 'out_for_delivery') then last.actor_id end,
  case when last.status in ('picked_up', 'in_transit', 'out_for_delivery') then last.actor_name end,
  outing.actor_id, outing.actor_name, coalesce(outing.attempts, 0), outing.went_out_at,
  outing.at, case when last.status = 'out_for_delivery' and p.needs_second
      -- بات معه منذ أمس أو قبله. ما خرج اليوم ينتظر إقفال يومه، في أي ساعة بُنيت البيانات
      and (p.out_at at time zone 'Asia/Baghdad')::date < (now() at time zone 'Asia/Baghdad')::date
    then p.out_at + interval '10 hours' end,
  case when last.status = 'delivered' then null else failure.at end,
  case when 1 + p.any_reason % 5 = 4 then failure.at end,
  case when last.status <> 'delivered' then why.code end,
  case when last.status <> 'delivered' then why.id end,
  case when last.status <> 'delivered' then why.label end,
  p.created_at, last.at
from demo_plan p
cross join lateral (
  select e.* from demo_events e where e.shipment_id = p.id order by e.step desc limit 1
) last
left join lateral (
  select e.actor_id, e.actor_name, e.at, count(*) over () as attempts,
    min(e.at) over () as went_out_at
  from demo_events e where e.shipment_id = p.id and e.type in ('go_out', 'start_visit') order by e.step desc limit 1
) outing on true
left join lateral (
  select e.at from demo_events e where e.shipment_id = p.id and e.type = 'fail_attempt'
    and e.at > outing.at
) failure on true
left join reasons why on why.is_built_in and failure.at is not null and why.code =
  (array['no_answer', 'phone_off', 'refused', 'address_problem', 'not_available'])
    [1 + p.any_reason % 5];

-- أكثر الشحنات يدخلها موظفونا، وبعضها يرفعه التاجر بملف أو يصل من نظامه
insert into shipment_events (at, shipment_id, type, status, actor_id, actor_name, branch_id, details,
  reason, note)
select e.at, e.shipment_id, e.type, e.status, case when source.name is null then e.actor_id end,
  case when source.name is null then e.actor_name else p.merchant_name end, e.branch_id,
  case when source.name is not null then jsonb_build_object('source', source.name) end,
  case when e.type = 'fail_attempt' then
    (array['no_answer', 'phone_off', 'refused', 'address_problem', 'not_available'])
      [1 + p.any_reason % 5] end,
  case e.type when 'cancel' then 'ألغاها التاجر' when 'confirm_return' then 'الزبون لا يريدها'
    when 'declare_lost' then 'لم تصل مع الرحلة' end
from demo_events e join demo_plan p on p.id = e.shipment_id
cross join lateral (select case when e.type = 'create' then
  (array['app', 'app', 'excel', 'link'])[1 + p.any_sender % 10] end as name) source
order by e.at;

-- كبر الجدول في لحظة، ولا تعرف القاعدة ذلك حتى نخبرها
analyze shipments;
insert into branch_days as d (day, branch_id, created, out_for_delivery, delivered,
  delivered_of_out, failed, returned, collected, fees)
select (e.at at time zone 'Asia/Baghdad')::date, e.branch_id,
  count(*) filter (where e.type = 'create'), count(*) filter (where e.type in ('go_out', 'start_visit')),
  count(*) filter (where e.type = 'deliver'),
  count(*) filter (where e.type in ('go_out', 'start_visit') and s.status = 'delivered' and e.at = s.listed_at),
  count(*) filter (where e.type = 'fail_attempt'),
  count(*) filter (where e.type = 'return_to_merchant'),
  coalesce(sum(s.cod_amount) filter (where e.type = 'deliver'), 0),
  coalesce(sum(s.fee) filter (where e.type = 'deliver'), 0)
from demo_events e join shipments s on s.id = e.shipment_id
group by 1, 2
on conflict (day, branch_id) do update set
  created = d.created + excluded.created,
  out_for_delivery = d.out_for_delivery + excluded.out_for_delivery,
  delivered = d.delivered + excluded.delivered,
  delivered_of_out = d.delivered_of_out + excluded.delivered_of_out,
  failed = d.failed + excluded.failed, returned = d.returned + excluded.returned,
  collected = d.collected + excluded.collected, fees = d.fees + excluded.fees;
insert into courier_visits as v (day, courier_id, branch_id, delivered, failed)
select (e.at at time zone 'Asia/Baghdad')::date, e.actor_id, e.branch_id,
  count(*) filter (where e.type = 'deliver'), count(*) filter (where e.type = 'fail_attempt')
from demo_events e where e.type in ('deliver', 'fail_attempt')
group by 1, 2, 3
on conflict (day, courier_id, branch_id) do update set
  delivered = v.delivered + excluded.delivered, failed = v.failed + excluded.failed;
