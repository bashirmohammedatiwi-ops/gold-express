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
-- هل في الاتفاق سعر أقل من المسموح، أو وجهة بلا حد؟ السعر الموحد يُفحص على كل وجهة ومصدر يشملهما
create function is_below_floor(p_agreement integer) returns boolean language sql stable as $$
  with checked as (
    select r.id, r.fee, (
      select f.min_fee from price_floors f
      where f.kind = 'delivery' and f.governorate = z.governorate and f.is_center = z.is_center
        and (f.origin_branch_id is null or f.origin_branch_id = b.id)
      order by f.origin_branch_id nulls last limit 1
    ) as min_fee
    from agreement_rates r
    left join lateral (
      select distinct a.governorate, a.is_center from areas a
      where a.is_active and (r.area_id is null or r.area_id = a.id)
        and (r.governorate is null or r.governorate = a.governorate)
        and (r.is_center is null or r.is_center = a.is_center)
    ) z on true
    left join branch_directory b on r.origin_branch_id is null or r.origin_branch_id = b.id
    where r.agreement_id = p_agreement
  )
  select exists (select 1 from checked where min_fee is null or fee < min_fee)
    or exists (
      select 1 from agreements a where a.id = p_agreement and a.return_fee is not null
        and a.return_fee < coalesce(
          (select f.min_fee from price_floors f where f.kind = 'return'), a.return_fee + 1)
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
create function merchant_ids_named(p_text text) returns setof integer
  language sql stable security definer set search_path = public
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
