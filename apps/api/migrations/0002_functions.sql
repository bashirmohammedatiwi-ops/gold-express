-- ما تنفذه القاعدة بنفسها: الأقسام الشهرية، ومنع تعديل السجلات، والأسعار، وأرقام الأيام.

-- ─── سجلات للإضافة فقط، حتى على مالك القاعدة ───
create function is_append_only() returns trigger language plpgsql
  as $$ begin raise exception '% is append-only', tg_table_name; end $$;
--> statement-breakpoint
create trigger audit_log_no_change before update or delete or truncate on audit_log
  for each statement execute function is_append_only();
--> statement-breakpoint
create trigger shipment_events_no_change before update or delete or truncate on shipment_events
  for each statement execute function is_append_only();
--> statement-breakpoint

-- ─── أقسام شهرية: القديم يُنقل إلى الأرشيف بفصل قسمه، بلا حذف سطر ───
create table audit_log_other partition of audit_log default;
--> statement-breakpoint
alter table audit_log_other enable row level security;
--> statement-breakpoint
create table shipment_events_other partition of shipment_events default;
--> statement-breakpoint
alter table shipment_events_other enable row level security;
--> statement-breakpoint
-- تُستدعى مع كل ترحيل، فتبقى أقسام السنتين القادمتين جاهزة
create function ensure_partitions(from_month date, months integer) returns void
  language plpgsql as $$
declare
  parent text;
  starts date;
  part text;
begin
  foreach parent in array array['audit_log', 'shipment_events'] loop
    for i in 0..months - 1 loop
      starts := (date_trunc('month', from_month) + make_interval(months => i))::date;
      part := parent || '_' || to_char(starts, 'YYYY_MM');
      if to_regclass(part) is null then
        execute format(
          'create table %I partition of %I for values from (%L) to (%L)', part, parent,
          starts::text || ' 00:00+00', (starts + interval '1 month')::date::text || ' 00:00+00');
        -- القسم لا يُقرأ مباشرة، فالوصول من الجدول الأصلي وحده حيث السياسات
        execute format('alter table %I enable row level security', part);
      end if;
    end loop;
  end loop;
end $$;
--> statement-breakpoint
-- كم شهراً بعد هذا الشهر قسمه جاهز في كل السجلات. بعد نفادها تُكتب السجلات في القسم الاحتياطي ويصعب فصلها
create function partition_months_left() returns integer
  language sql stable as $$
  select coalesce(min(i) - 1, 36)::integer from generate_series(1, 36) i
  where exists (
    select 1 from unnest(array['audit_log', 'shipment_events']) parent
    where to_regclass(parent || to_char(date_trunc('month', now()) + make_interval(months => i), '_YYYY_MM')) is null
  )
$$;
--> statement-breakpoint

-- ─── الأسعار ───
-- أربعة مستويات بترتيبها: اتفاق المتجر، ثم اتفاق التاجر، ثم قائمته، ثم السعر العام.
-- المستوى يغلب الدقة، والأدق يغلب داخل المستوى. لا صف يعني لا سعر.
-- p_trial اتفاق لم يسرِ بعد، يُحسب كأنه سارٍ مكان سابقه للجهة نفسها. يُستعمل لعرض أثره قبل الموافقة.
-- تعمل بصلاحية المالك، فيُسعّر من لا يرى الأسعار. ولا ترجع غير الأجرة ومصدرها
create function price_for(
  p_merchant integer, p_store integer, p_list integer, p_origin integer,
  p_area integer, p_at timestamptz, p_trial integer default null
) returns table (fee bigint, source text, agreement_id integer)
language sql stable security definer set search_path = public as $$
  with destination as (select governorate, is_center from areas where id = p_area),
  agreed as (
    select r.fee, a.id as agreement_id,
      case when a.store_id is null then 2 else 1 end as level,
      array[r.area_id is null, r.is_center is null, r.governorate is null,
        r.origin_branch_id is null] as vagueness
    from agreements a
    join agreement_rates r on r.agreement_id = a.id
    cross join destination d
    where a.merchant_id = p_merchant and (a.store_id is null or a.store_id = p_store)
      and (a.id = p_trial or (
        a.status = 'agreed' and a.starts_at <= p_at and (a.ends_at is null or a.ends_at > p_at)
        and not exists (select 1 from agreements t
          where t.id = p_trial and t.store_id is not distinct from a.store_id)
      ))
      and (r.origin_branch_id is null or r.origin_branch_id = p_origin)
      and (r.area_id is null or r.area_id = p_area)
      and (r.governorate is null or r.governorate = d.governorate)
      and (r.is_center is null or r.is_center = d.is_center)
  ),
  listed as (
    select distinct on (p.price_list_id is null, p.origin_branch_id is null)
      p.fee, case when p.price_list_id is null then 4 else 3 end as level,
      array[p.origin_branch_id is null] as vagueness
    from prices p
    join destination d on d.governorate = p.governorate and d.is_center = p.is_center
    where p.effective_from <= p_at
      and (p.price_list_id is null or p.price_list_id = p_list)
      and (p.origin_branch_id is null or p.origin_branch_id = p_origin)
    order by p.price_list_id is null, p.origin_branch_id is null, p.effective_from desc, p.id desc
  )
  select c.fee, (array['store_agreement', 'merchant_agreement', 'price_list', 'general'])[c.level],
    c.agreement_id
  from (
    select agreed.fee, agreed.level, agreed.vagueness, agreed.agreement_id from agreed
    union all
    select listed.fee, listed.level, listed.vagueness, null from listed where listed.fee is not null
  ) c
  order by c.level, c.vagueness
  limit 1
$$;
--> statement-breakpoint
revoke all on function
  price_for(integer, integer, integer, integer, integer, timestamptz, integer) from public;
--> statement-breakpoint
grant execute on function
  price_for(integer, integer, integer, integer, integer, timestamptz, integer) to dahab_app;
--> statement-breakpoint
-- الاتفاقات التي فيها سعر أقل من المسموح أو وجهة بلا حد: اتفاق واحد، أو كل السارية الآن.
-- تُحسب كلها دفعة واحدة، لأن الرئيسية تعدّها. السعر الموحد يُفحص على كل وجهة ومصدر يشملهما
create function agreements_below_floor(p_agreement integer default null)
returns setof integer language sql stable as $$
  with chosen as (
    select a.id, a.return_fee from agreements a
    where a.id = p_agreement or (p_agreement is null and a.status = 'agreed'
      and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now()))
  ),
  destinations as materialized (
    select z.governorate, z.is_center, g.min_fee as general, s.highest, s.by_branch,
      coalesce(s.branches, 0) = (select count(*) from branch_directory) as has_every_branch
    from (select distinct governorate, is_center from areas where is_active) z
    left join price_floors g on g.kind = 'delivery' and g.governorate = z.governorate
      and g.is_center = z.is_center and g.origin_branch_id is null
    left join lateral (
      select max(f.min_fee) as highest, count(*) as branches,
        jsonb_object_agg(f.origin_branch_id, f.min_fee) as by_branch
      from price_floors f
      where f.kind = 'delivery' and f.governorate = z.governorate and f.is_center = z.is_center
        and f.origin_branch_id is not null
      having count(*) > 0
    ) s on true
  ),
  rates as (
    select r.agreement_id, r.origin_branch_id, r.fee, r.area_id is not null and not a.is_active
        as is_closed, coalesce(a.governorate, r.governorate) as governorate,
      coalesce(a.is_center, r.is_center) as is_center
    from chosen c
    join agreement_rates r on r.agreement_id = c.id
    left join areas a on a.id = r.area_id
  )
  select r.agreement_id from rates r
  left join destinations d on not r.is_closed
    and (r.governorate is null or r.governorate = d.governorate)
    and (r.is_center is null or r.is_center = d.is_center)
  where case
    when d.governorate is null then true
    when r.origin_branch_id is not null then coalesce(
      r.fee < coalesce((d.by_branch ->> r.origin_branch_id::text)::bigint, d.general), true)
    else coalesce(r.fee < d.highest, false)
      or (not d.has_every_branch and coalesce(r.fee < d.general, true))
  end
  union
  select c.id from chosen c where c.return_fee < coalesce(
    (select f.min_fee from price_floors f where f.kind = 'return'), c.return_fee + 1)
$$;
--> statement-breakpoint
-- أجور شحنات آخر 30 يوماً إلى وجهة، لو حُسبت بالأسعار السارية الآن. يُستدعى قبل السعر المقترح وبعده.
-- من لا اتفاق له يدفع كغيره على قائمته ومن فرعه، فيُحسب السعر مرة لكل قائمة وفرع، لا لكل شحنة.
-- تعمل بصلاحية المالك لتقرأ من الفهرس وحده، ولا ترجع غير المجموع
create function fees_to_zone(
  p_governorate text, p_is_center boolean, p_list integer, p_origin integer
) returns table (shipments bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not app_can_for_company('prices.write') then raise exception 'not allowed'; end if;
  return query
  with sent as (
    select s.merchant_id, s.store_id, s.origin_branch_id, s.area_id, count(*) as n
    from shipments s
    where s.area_id in (select a.id from areas a
        where a.governorate = p_governorate and a.is_center = p_is_center)
      and s.created_at > now() - interval '30 days'
      and (p_origin is null or s.origin_branch_id = p_origin)
    group by 1, 2, 3, 4
  ),
  deals as (
    select distinct a.merchant_id from agreements a
    where a.status = 'agreed' and (a.ends_at is null or a.ends_at > now())
  ),
  senders as (
    select case when d.merchant_id is not null then s.merchant_id end as merchant,
      case when d.merchant_id is not null then s.store_id end as store,
      m.price_list_id as list, s.origin_branch_id as origin,
      case when d.merchant_id is not null then s.area_id else min(s.area_id) over () end as area,
      s.n
    from sent s
    join merchants m on m.id = s.merchant_id
    left join deals d on d.merchant_id = s.merchant_id
    where p_list is null or m.price_list_id = p_list
  ),
  volume as (
    select merchant, store, list, origin, area, sum(n) as n from senders group by 1, 2, 3, 4, 5
  )
  select coalesce(sum(v.n), 0)::bigint, coalesce(sum(v.n * p.fee), 0)::bigint
  from volume v
  left join lateral
    price_for(v.merchant, v.store, v.list, v.origin, v.area, clock_timestamp()) p on true;
end $$;
--> statement-breakpoint
revoke all on function fees_to_zone(text, boolean, integer, integer) from public;
--> statement-breakpoint
grant execute on function fees_to_zone(text, boolean, integer, integer) to dahab_app;
--> statement-breakpoint
-- الآن، وكل لحظة قادمة يتغير فيها سعر يدفعه مرسل: سعر عام أو في قائمة، أو اتفاق يبدأ أو ينتهي.
-- ما يُفحص عند الربط والنقل هو هذه اللحظات كلها، فلا يمر سعر مسجل ليوم غد
create function price_moments(p_until timestamptz, p_lists integer[], p_merchant integer)
returns setof timestamptz language sql stable as $$
  select now()
  union
  select p.effective_from from prices p
  where p.effective_from > now() and p.effective_from <= p_until
    and (p.price_list_id is null or p_lists is null or p.price_list_id = any (p_lists))
  union
  select t.at from agreements a cross join lateral (values (a.starts_at), (a.ends_at)) t (at)
  where a.status = 'agreed' and (p_merchant is null or a.merchant_id = p_merchant)
    and t.at > now() and t.at <= p_until
$$;
--> statement-breakpoint
-- سعر كل الفروع يُقارن بأعلى حد لأي فرع، لأنه يسري عليها كلها. وسعر الفرع بحده هو، ثم الحد العام.
-- وجهة بلا حد تُعامل كأنها تحته، كما في الاتفاقات
create function is_below_floor(p_origin integer, p_governorate text, p_is_center boolean, p_fee bigint)
returns boolean language sql stable as $$
  select coalesce(p_fee < case
      when p_origin is not null then coalesce(own, general)
      when general is not null then highest
    end, true)
  from (
    select max(min_fee) as highest,
      max(min_fee) filter (where origin_branch_id is null) as general,
      max(min_fee) filter (where origin_branch_id = p_origin) as own
    from price_floors
    where kind = 'delivery' and governorate = p_governorate and is_center = p_is_center
  ) f
$$;
--> statement-breakpoint
-- هل في القائمة سعر، حالي أو قادم، تحت الحد؟ ما لا سعر له فيها يبقى على العام
create function price_list_below_floor(p_list integer) returns boolean
language sql stable as $$
  select exists (
    select 1 from (
      (select distinct on (origin_branch_id, governorate, is_center)
        origin_branch_id, governorate, is_center, fee
      from prices where price_list_id = p_list and effective_from <= now()
      order by origin_branch_id, governorate, is_center, effective_from desc, id desc)
      union all
      select origin_branch_id, governorate, is_center, fee
      from prices where price_list_id = p_list and effective_from > now()
    ) p
    where p.fee is not null
      and exists (select 1 from areas a where a.is_active and a.governorate = p.governorate
        and a.is_center = p.is_center)
      and is_below_floor(p.origin_branch_id, p.governorate, p.is_center, p.fee)
  )
$$;
--> statement-breakpoint
create extension if not exists btree_gist;
--> statement-breakpoint
alter table agreements add constraint agreements_no_overlap exclude using gist (
  merchant_id with =, (coalesce(store_id, 0)) with =, tstzrange(starts_at, ends_at) with &&
) where (status = 'agreed');
--> statement-breakpoint
alter table branch_ownerships add constraint branch_ownerships_no_overlap exclude using gist (
  branch_id with =, tstzrange(starts_at, ends_at) with &&
);
--> statement-breakpoint
-- يرجع أرقاماً فقط، فيستطيع فرع الوجهة البحث باسم تاجر لا يرى ملفه
-- rows تقدير للمخطط: الاسم يطابق قليلاً من التجار. بلا هذا يظنهم ألفاً ويقرأ الشحنات كلها
create function merchant_ids_named(p_text text) returns setof integer
  language sql stable security definer rows 5 set search_path = public
  as $$ select id from merchants where name ilike p_text order by id desc limit 100 $$;
--> statement-breakpoint
revoke all on function merchant_ids_named(text) from public;
--> statement-breakpoint
grant execute on function merchant_ids_named(text) to dahab_app;
--> statement-breakpoint

-- ─── أرقام الأيام ───
-- يضيف إلى أرقام اليوم. فرع يسجل حدثاً قد لا يكون ضمن نطاق القراءة، لذلك تعمل بصلاحية المالك
create function bump_branch_day(
  p_at timestamptz, p_branch integer, p_created integer, p_out integer, p_delivered integer,
  p_delivered_of_out integer, p_forced integer, p_failed integer, p_returned integer,
  p_collected bigint
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (app_is_staff() or coalesce(app_scope() = 'system', false)) then
    raise exception 'not allowed';
  end if;
  insert into branch_days as d (day, branch_id, created, out_for_delivery, delivered,
    delivered_of_out, forced, failed, returned, collected)
  values ((p_at at time zone 'Asia/Baghdad')::date, p_branch, p_created, p_out, p_delivered,
    p_delivered_of_out, p_forced, p_failed, p_returned, p_collected)
  on conflict (day, branch_id) do update set
    created = d.created + excluded.created,
    out_for_delivery = d.out_for_delivery + excluded.out_for_delivery,
    delivered = d.delivered + excluded.delivered,
    delivered_of_out = d.delivered_of_out + excluded.delivered_of_out,
    forced = d.forced + excluded.forced,
    failed = d.failed + excluded.failed,
    returned = d.returned + excluded.returned,
    collected = d.collected + excluded.collected;
end $$;
--> statement-breakpoint
revoke all on function bump_branch_day from public;
--> statement-breakpoint
grant execute on function bump_branch_day to dahab_app;
--> statement-breakpoint

create sequence shipment_number_seq;
--> statement-breakpoint
grant usage on sequence shipment_number_seq to dahab_app;
--> statement-breakpoint
-- عدّاد مؤقت، فلا حاجة لحفظه بعد انقطاع مفاجئ
alter table rate_counters set unlogged;
