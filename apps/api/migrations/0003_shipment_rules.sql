-- ─── من يرى ماذا ───
create function app_role() returns text language sql stable
  as $$ select nullif(current_setting('app.role', true), '') $$;
--> statement-breakpoint
-- الشريك نطاقه الشركة، لكنه طرف خارجي ولا يرى بياناتها الداخلية
create or replace function app_sees_all() returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (app_scope() = 'company' and app_role() is distinct from 'partner'), false) $$;
--> statement-breakpoint
create function app_is_staff() returns boolean language sql stable
  as $$ select coalesce(app_role() not in ('merchant', 'partner'), false) $$;
--> statement-breakpoint
-- مديرو المستويات الثلاثة
create function app_is_manager() returns boolean language sql stable
  as $$ select coalesce(app_role() in ('hq_admin', 'region_manager', 'branch_manager'), false) $$;
--> statement-breakpoint
-- ما يخص الشركة كلها، كالفروع والأسعار، تكتبه الإدارة العامة وحدها
create function app_is_admin() returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (app_scope() = 'company' and app_role() = 'hq_admin'), false) $$;
--> statement-breakpoint
-- نسخة من GRANTABLE_ROLES في access.ts، ويقارنهما اختبار
create function app_can_grant(p_role text) returns boolean language sql stable
  as $$ select coalesce(case app_role()
    when 'hq_admin' then true
    when 'region_manager' then p_role in
      ('branch_manager', 'operations', 'accountant', 'support', 'courier', 'merchant')
    when 'branch_manager' then p_role in
      ('operations', 'accountant', 'support', 'courier', 'merchant')
  end, false) $$;
--> statement-breakpoint
-- فروع نطاق المستخدم. تُحسب مرة واحدة لكل استعلام
create function app_branch_ids() returns integer[] language sql stable
  as $$ select case app_scope()
    when 'branch' then array[app_branch_id()]
    when 'region' then array(select b.id from branches b where b.region_id = app_region_id())
    else '{}'::integer[] end $$;
--> statement-breakpoint
drop policy regions_insert on regions;
--> statement-breakpoint
drop policy regions_update on regions;
--> statement-breakpoint
create policy regions_insert on regions for insert with check ((select app_is_admin()));
--> statement-breakpoint
create policy regions_update on regions for update using ((select app_is_admin()));
--> statement-breakpoint
drop policy branches_insert on branches;
--> statement-breakpoint
drop policy branches_update on branches;
--> statement-breakpoint
create policy branches_insert on branches for insert with check ((select app_is_admin()));
--> statement-breakpoint
create policy branches_update on branches for update using ((select app_is_admin()));
--> statement-breakpoint
-- ─── المستخدمون: القراءة أوسع من الكتابة ───
drop policy users_in_scope on users;
--> statement-breakpoint
create policy users_read on users for select using (
  (select app_sees_all())
  or id = (select app_user_id())
  or ((select app_is_staff()) and (
    branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  ))
);
--> statement-breakpoint
-- الشرط على الصف قبل التعديل وبعده: لا يرفع أحد نفسه، ولا يمس من هو فوقه
create policy users_insert on users for insert with check (
  (select app_scope()) = 'system'
  or (app_can_grant(role) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  ))
);
--> statement-breakpoint
create policy users_update on users for update using (
  (select app_scope()) = 'system'
  or (id <> (select app_user_id()) and app_can_grant(role) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  ))
);
--> statement-breakpoint
-- ─── أسرار الدخول: للنظام وحده ───
drop policy sessions_of_visible_users on sessions;
--> statement-breakpoint
create policy sessions_system on sessions for all using ((select app_scope()) = 'system');
--> statement-breakpoint
drop policy recovery_codes_of_visible_users on recovery_codes;
--> statement-breakpoint
create policy recovery_codes_system on recovery_codes for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table user_secrets enable row level security;
--> statement-breakpoint
create policy user_secrets_system on user_secrets for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table known_devices enable row level security;
--> statement-breakpoint
create policy known_devices_system on known_devices for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table login_throttle enable row level security;
--> statement-breakpoint
create policy login_throttle_system on login_throttle for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table processed_requests enable row level security;
--> statement-breakpoint
create policy processed_requests_own on processed_requests for all
  using ((select app_scope()) = 'system' or actor_id = (select app_user_id()));
--> statement-breakpoint
-- لا يكتب أحد في السجل باسم غيره أو في سجل فرع آخر
drop policy audit_append on audit_log;
--> statement-breakpoint
create policy audit_append on audit_log for insert with check (
  (select app_scope()) = 'system'
  or (actor_id = (select app_user_id()) and (
    (select app_sees_all())
    or ((select app_is_staff()) and (
      branch_id = any ((select app_branch_ids())::integer[])
      or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
    ))
  ))
);
--> statement-breakpoint
-- أسماء الفروع ليست سراً: الشحنة القادمة من بغداد يظهر اسم فرعها في النجف
create view branch_directory as select id, code, name from branches;
--> statement-breakpoint
alter table stations enable row level security;
--> statement-breakpoint
create policy stations_read on stations for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy stations_write on stations for all using (
  (select app_is_admin())
  or ((select app_is_manager()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
alter table merchants enable row level security;
--> statement-breakpoint
create policy merchants_read on merchants for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy merchants_write on merchants for all using (
  (select app_is_admin())
  or ((select app_is_manager()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
alter table areas enable row level security;
--> statement-breakpoint
create policy areas_read on areas for select using ((select app_scope()) is not null);
--> statement-breakpoint
create policy areas_insert on areas for insert with check ((select app_is_admin()));
--> statement-breakpoint
create policy areas_update on areas for update using ((select app_is_admin()));
--> statement-breakpoint
alter table price_lists enable row level security;
--> statement-breakpoint
create policy price_lists_read on price_lists for select
  using ((select app_sees_all()) or (select app_is_staff()));
--> statement-breakpoint
create policy price_lists_insert on price_lists for insert with check ((select app_is_admin()));
--> statement-breakpoint
alter table prices enable row level security;
--> statement-breakpoint
create policy prices_read on prices for select using (
  (select app_sees_all())
  or ((select app_is_staff())
    and (merchant_id is null or merchant_id in (select m.id from merchants m)))
);
--> statement-breakpoint
create policy prices_insert on prices for insert with check ((select app_is_admin()));
--> statement-breakpoint
alter table fee_shares enable row level security;
--> statement-breakpoint
create policy fee_shares_read on fee_shares for select
  using ((select app_sees_all()) or (select app_is_staff()));
--> statement-breakpoint
create policy fee_shares_insert on fee_shares for insert with check ((select app_is_admin()));
--> statement-breakpoint
-- الشحنة يراها فرع المصدر، وفرع الوجهة، والفرع الموجودة فيه، والفرع القادمة إليه
alter table shipments enable row level security;
--> statement-breakpoint
create policy shipments_in_scope on shipments for all using (
  (select app_sees_all())
  or ((select app_is_staff()) and (
    origin_branch_id = any ((select app_branch_ids())::integer[])
    or destination_branch_id = any ((select app_branch_ids())::integer[])
    or current_branch_id = any ((select app_branch_ids())::integer[])
    or next_branch_id = any ((select app_branch_ids())::integer[])
  ))
);
--> statement-breakpoint
alter table shipment_events enable row level security;
--> statement-breakpoint
create policy shipment_events_read on shipment_events for select using (
  (select app_sees_all()) or exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy shipment_events_append on shipment_events for insert with check (
  (select app_scope()) = 'system'
  or (actor_id = (select app_user_id())
    and exists (select 1 from shipments s where s.id = shipment_id))
);
--> statement-breakpoint
alter table branch_days enable row level security;
--> statement-breakpoint
create policy branch_days_read on branch_days for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
-- ─── أحداث الشحنات: للإضافة فقط ومقسمة حسب الشهر ───
create trigger shipment_events_no_change before update or delete or truncate on shipment_events
  for each statement execute function audit_log_is_append_only();
--> statement-breakpoint
create or replace function audit_log_is_append_only() returns trigger language plpgsql
  as $$ begin raise exception '% is append-only', tg_table_name; end $$;
--> statement-breakpoint
create table shipment_events_other partition of shipment_events default;
--> statement-breakpoint
-- تُستدعى مع كل ترحيل، فتبقى أقسام السنتين القادمتين جاهزة
create function ensure_event_partitions(from_month date, months integer) returns void
  language plpgsql as $$
declare
  starts date;
  part text;
begin
  for i in 0..months - 1 loop
    starts := (date_trunc('month', from_month) + make_interval(months => i))::date;
    part := 'shipment_events_' || to_char(starts, 'YYYY_MM');
    if to_regclass(part) is null then
      execute format(
        'create table %I partition of shipment_events for values from (%L) to (%L)',
        part, starts::text || ' 00:00+00', (starts + interval '1 month')::date::text || ' 00:00+00');
      -- القسم لا يُقرأ مباشرة، فالوصول من الجدول الأصلي وحده حيث السياسات
      execute format('alter table %I enable row level security', part);
    end if;
  end loop;
end $$;
--> statement-breakpoint
alter table shipment_events_other enable row level security;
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
-- يضيف إلى أرقام اليوم. فرع يسجل حدثاً قد لا يكون ضمن نطاق القراءة، لذلك تعمل بصلاحية المالك
create function bump_branch_day(
  p_at timestamptz, p_branch integer, p_created integer, p_out integer, p_delivered integer,
  p_failed integer, p_returned integer, p_collected bigint
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (app_is_staff() or coalesce(app_scope() = 'system', false)) then
    raise exception 'not allowed';
  end if;
  insert into branch_days as d
    (day, branch_id, created, out_for_delivery, delivered, failed, returned, collected)
  values ((p_at at time zone 'Asia/Baghdad')::date, p_branch,
    p_created, p_out, p_delivered, p_failed, p_returned, p_collected)
  on conflict (day, branch_id) do update set
    created = d.created + excluded.created,
    out_for_delivery = d.out_for_delivery + excluded.out_for_delivery,
    delivered = d.delivered + excluded.delivered,
    failed = d.failed + excluded.failed,
    returned = d.returned + excluded.returned,
    collected = d.collected + excluded.collected;
end $$;
--> statement-breakpoint
revoke all on function
  bump_branch_day(timestamptz, integer, integer, integer, integer, integer, integer, bigint)
  from public;
--> statement-breakpoint
grant execute on function
  bump_branch_day(timestamptz, integer, integer, integer, integer, integer, integer, bigint)
  to dahab_app;
--> statement-breakpoint
create sequence shipment_number_seq;
--> statement-breakpoint
grant usage on sequence shipment_number_seq to dahab_app;
--> statement-breakpoint
grant select on branch_directory, branch_days to dahab_app;
--> statement-breakpoint
grant select, insert, update on stations, merchants, areas, shipments to dahab_app;
--> statement-breakpoint
-- الأسعار والأحداث لا تُعدَّل بعد إضافتها
grant select, insert on price_lists, prices, fee_shares, shipment_events to dahab_app;
--> statement-breakpoint
grant select, insert, update, delete on processed_requests to dahab_app;
--> statement-breakpoint
grant select, insert, update on user_secrets to dahab_app;
--> statement-breakpoint
grant select, insert, update, delete on known_devices to dahab_app;
--> statement-breakpoint
-- الجلسات المنتهية تُحذف بعد شهر
grant delete on sessions to dahab_app;
