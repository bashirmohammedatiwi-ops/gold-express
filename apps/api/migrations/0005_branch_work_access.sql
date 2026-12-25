-- من يرى عمل الفروع ومن يكتبه: المسح والرحلات ويوم المندوب. الدوال app_* من 0001.
create function app_in_branch(p_branch integer) returns boolean language sql stable
  as $$ select app_sees_all() or (app_is_staff() and p_branch = any (app_branch_ids())) $$;
--> statement-breakpoint

-- وجهة الرحلة والكيس قد تكون خارج نطاق من يفتحها
create or replace view branch_directory as select id, code, name, is_active from branches;
--> statement-breakpoint

-- ─── أرقام العمل والعطل: يقرؤها الفرع وتحددها الإدارة العامة ───
alter table work_rules enable row level security;
--> statement-breakpoint
create policy work_rules_read on work_rules for select
  using (branch_id is null or app_in_branch(branch_id));
--> statement-breakpoint
create policy work_rules_write on work_rules for all
  using ((select app_can_for_company('work_rules.write')));
--> statement-breakpoint
alter table holidays enable row level security;
--> statement-breakpoint
create policy holidays_read on holidays for select
  using (branch_id is null or app_in_branch(branch_id));
--> statement-breakpoint
create policy holidays_write on holidays for all
  using ((select app_can_for_company('work_rules.write')));
--> statement-breakpoint

-- ─── الرحلات والأكياس: يراها الفرعان، ويكتبها من يعمل في المخزن أو يقودها ───
alter table trips enable row level security;
--> statement-breakpoint
create policy trips_read on trips for select
  using (app_in_branch(from_branch_id) or app_in_branch(to_branch_id));
--> statement-breakpoint
create policy trips_insert on trips for insert
  with check ((select app_may(array['shipments.store'])) and app_in_branch(from_branch_id));
--> statement-breakpoint
create policy trips_update on trips for update using (
  (select app_may(array['shipments.store', 'shipments.carry']))
  and (app_in_branch(from_branch_id) or app_in_branch(to_branch_id))
);
--> statement-breakpoint
alter table bags enable row level security;
--> statement-breakpoint
create policy bags_read on bags for select
  using (app_in_branch(from_branch_id) or app_in_branch(to_branch_id));
--> statement-breakpoint
create policy bags_insert on bags for insert
  with check ((select app_may(array['shipments.store'])) and app_in_branch(from_branch_id));
--> statement-breakpoint
create policy bags_update on bags for update using (
  (select app_may(array['shipments.store', 'shipments.carry']))
  and (app_in_branch(from_branch_id) or app_in_branch(to_branch_id))
);
--> statement-breakpoint
alter table trip_shipments enable row level security;
--> statement-breakpoint
create policy trip_shipments_read on trip_shipments for select
  using (exists (select 1 from trips t where t.id = trip_id));
--> statement-breakpoint
create policy trip_shipments_write on trip_shipments for all using (
  (select app_may(array['shipments.store', 'shipments.carry']))
  and exists (select 1 from trips t where t.id = trip_id)
);
--> statement-breakpoint

-- ─── المندوبون: إعدادهم وإجازاتهم ويومهم. من يرى المندوب في فرعه يراها ───
alter table courier_setups enable row level security;
--> statement-breakpoint
create policy courier_setups_read on courier_setups for select
  using (exists (select 1 from users u where u.id = courier_id));
--> statement-breakpoint
create policy courier_setups_write on courier_setups for all using (
  (select app_may(array['couriers.supervise'])) and exists (select 1 from users u where u.id = courier_id)
);
--> statement-breakpoint
alter table courier_areas enable row level security;
--> statement-breakpoint
create policy courier_areas_read on courier_areas for select
  using (exists (select 1 from users u where u.id = courier_id));
--> statement-breakpoint
create policy courier_areas_write on courier_areas for all using (
  (select app_may(array['couriers.supervise'])) and exists (select 1 from users u where u.id = courier_id)
);
--> statement-breakpoint
alter table courier_leaves enable row level security;
--> statement-breakpoint
create policy courier_leaves_read on courier_leaves for select
  using (exists (select 1 from users u where u.id = courier_id));
--> statement-breakpoint
create policy courier_leaves_write on courier_leaves for all using (
  (select app_may(array['couriers.supervise'])) and exists (select 1 from users u where u.id = courier_id)
);
--> statement-breakpoint
alter table courier_days enable row level security;
--> statement-breakpoint
create policy courier_days_read on courier_days for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy courier_days_insert on courier_days for insert with check (
  app_in_branch(branch_id) and (
    (select app_may(array['couriers.witness', 'shipments.store']))
    or courier_id = (select app_user_id())
  )
);
--> statement-breakpoint
create policy courier_days_update on courier_days for update using (
  app_in_branch(branch_id) and (
    (select app_may(array['couriers.witness'])) or courier_id = (select app_user_id())
  )
);
--> statement-breakpoint

-- ─── محطة المسح: المسحة لا تُعدّل بعد حفظها ───
alter table scan_sessions enable row level security;
--> statement-breakpoint
create policy scan_sessions_read on scan_sessions for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy scan_sessions_insert on scan_sessions for insert with check (
  app_in_branch(branch_id) and (select app_may(array['shipments.store', 'couriers.witness']))
);
--> statement-breakpoint
create policy scan_sessions_update on scan_sessions for update using (
  app_in_branch(branch_id) and (select app_may(array['shipments.store', 'couriers.witness']))
);
--> statement-breakpoint
alter table scans enable row level security;
--> statement-breakpoint
create policy scans_read on scans for select
  using ((select app_scope()) = 'system'
    or exists (select 1 from scan_sessions s where s.id = session_id));
--> statement-breakpoint
create policy scans_insert on scans for insert with check (
  actor_id = (select app_user_id()) and exists (select 1 from scan_sessions s where s.id = session_id)
);
--> statement-breakpoint
create policy scans_clean_up on scans for delete using ((select app_scope()) = 'system');
--> statement-breakpoint

-- ─── القضايا ───
alter table cases enable row level security;
--> statement-breakpoint
create policy cases_read on cases for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy cases_insert on cases for insert with check (
  opened_by = (select app_user_id()) and app_in_branch(branch_id)
  and (select app_may(array['shipments.store', 'couriers.witness']))
);
--> statement-breakpoint
-- الشحنة قد تظهر في فرع لا يرى القضية، فتُغلق من هنا. من لا يرى الشحنة لا يغلق شيئاً
create function close_missing_case(p_shipment bigint, p_outcome text) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not app_may(array['shipments.carry', 'shipments.store', 'couriers.witness',
    'shipments.resolve', 'shipments.force_deliver']) then
    raise exception 'not allowed';
  end if;
  update cases set closed_at = now(), closed_by = app_user_id(), outcome = p_outcome
  where shipment_id = p_shipment and kind = 'missing' and closed_at is null;
end $$;
--> statement-breakpoint
revoke all on function close_missing_case(bigint, text) from public;
--> statement-breakpoint
grant execute on function close_missing_case(bigint, text) to dahab_app;
--> statement-breakpoint

-- من يمسح شحنة ليست من شحناته يعرف أين تذهب. لا يكشف إلا اسم الفرع
create function parcel_branch(p_number text) returns text
  language sql stable security definer set search_path = public as $$
  select b.name from shipments s join branches b on b.id = s.current_branch_id
  where s.number = p_number and app_is_staff()
$$;
--> statement-breakpoint
revoke all on function parcel_branch(text) from public;
--> statement-breakpoint
grant execute on function parcel_branch(text) to dahab_app;
--> statement-breakpoint

-- ─── الشحنة: الشاهد والمشرف يسجلان عليها أيضاً ───
alter policy shipments_update on shipments using (
  (select app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry', 'shipments.store',
    'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver',
    'couriers.witness', 'couriers.supervise'])) and (
    (select app_sees_all())
    or origin_branch_id = any ((select app_branch_ids())::integer[])
    or destination_branch_id = any ((select app_branch_ids())::integer[])
    or current_branch_id = any ((select app_branch_ids())::integer[])
    or next_branch_id = any ((select app_branch_ids())::integer[])
  )
);
--> statement-breakpoint

-- الشاهد والمشرف يكتبان ما يخص بقاءها مع المندوب وتوزيعها، ولا يغيّران شيئاً آخر فيها
create function guard_shipment_custody() returns trigger language plpgsql as $$
declare
  custody constant text[] := array['attempts', 'listed_at', 'not_reached_at', 'not_reached_days',
    'kept_at', 'keep_extended_at', 'return_decided_at', 'attempt_failed_at', 'address_failed_at',
    'failure_reason', 'postponed_to', 'planned_courier_id'];
begin
  if app_scope() is null or app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry',
    'shipments.store', 'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver'])
  then return new; end if;
  if to_jsonb(old) - custody is distinct from to_jsonb(new) - custody then
    raise exception 'not allowed to change shipment %', old.number;
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger shipments_guard_custody before update on shipments
  for each row execute function guard_shipment_custody();
--> statement-breakpoint

-- ─── حساب التطبيق ───
grant select, insert, update on
  work_rules, trips, bags, trip_shipments, courier_setups, courier_days, scan_sessions, cases
  to dahab_app;
--> statement-breakpoint
grant select, insert, delete on holidays, courier_areas, courier_leaves, scans to dahab_app;
--> statement-breakpoint
-- ما أُنزل قبل الانطلاق يخرج من المنفيست
grant delete on trip_shipments to dahab_app;
--> statement-breakpoint
create sequence bag_code_seq;
--> statement-breakpoint
grant usage on sequence bag_code_seq to dahab_app;
