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
-- الأقرب للتاجر يفوز، ثم الأقرب للفرع، ثم الأحدث بداية. سعر فارغ ينهي مستواه
create function price_for(
  p_merchant integer, p_list integer, p_origin integer,
  p_governorate text, p_center boolean, p_at timestamptz
) returns bigint language sql stable as $$
  select fee from (
    select distinct on (level, any_origin) level, any_origin, fee
    from (
      select fee, effective_from, id, origin_branch_id is null as any_origin,
        case when merchant_id is not null then 1 when price_list_id is not null then 2 else 3 end
          as level
      from prices
      where governorate = p_governorate and is_center = p_center and effective_from <= p_at
        and (origin_branch_id is null or origin_branch_id = p_origin)
        and (merchant_id is null or merchant_id = p_merchant)
        and (price_list_id is null or price_list_id = p_list)
    ) candidates
    order by level, any_origin, effective_from desc, id desc
  ) newest
  where fee is not null
  order by level, any_origin
  limit 1
$$;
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
