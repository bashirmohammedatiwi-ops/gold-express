-- من يرى ماذا، ومن يكتب ماذا. العزل داخل القاعدة يحمي حتى لو نسي الكود شرطاً في استعلام.
-- السيرفر يضبط هذه القيم داخل كل معاملة. إذا لم تُضبط، لا يظهر أي صف.
create function app_scope() returns text language sql stable
  as $$ select nullif(current_setting('app.scope', true), '') $$;
--> statement-breakpoint
create function app_user_id() returns uuid language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
create function app_region_id() returns integer language sql stable
  as $$ select nullif(current_setting('app.region_id', true), '')::integer $$;
--> statement-breakpoint
create function app_branch_id() returns integer language sql stable
  as $$ select nullif(current_setting('app.branch_id', true), '')::integer $$;
--> statement-breakpoint
create function app_role() returns text language sql stable
  as $$ select nullif(current_setting('app.role', true), '') $$;
--> statement-breakpoint
-- الأدوار وصلاحياتها من جدول roles، فالدور الجديد يعمل هنا دون ترحيل جديد
create function app_is_staff() returns boolean language sql stable
  as $$ select coalesce((select is_staff from roles where key = app_role()), false) $$;
--> statement-breakpoint
create function app_can(p_permission text) returns boolean language sql stable
  as $$ select coalesce(
    (select p_permission = any (permissions) from roles where key = app_role()), false) $$;
--> statement-breakpoint
-- موظف يملك واحدة منها على الأقل. عمليات النظام الداخلية لا دور لها
create function app_may(p_permissions text[]) returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (select is_staff and p_permissions && permissions from roles where key = app_role()),
    false) $$;
--> statement-breakpoint
-- system: عمليات الدخول والمهام الداخلية. company: موظف نطاقه الشركة كلها.
-- الشريك نطاقه الشركة، لكنه طرف خارجي ولا يرى بياناتها الداخلية
create function app_sees_all() returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (app_scope() = 'company' and app_is_staff()), false) $$;
--> statement-breakpoint
-- ما يخص الشركة كلها، كالفروع والأسعار، لا يكتبه إلا من نطاقه الشركة
create function app_can_for_company(p_permission text) returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (app_scope() = 'company' and app_can(p_permission)), false) $$;
--> statement-breakpoint
create function app_can_grant(p_role text) returns boolean language sql stable
  as $$ select coalesce((select 'system.manage' = any (permissions) or p_role = any (grants)
    from roles where key = app_role()), false) $$;
--> statement-breakpoint
-- فروع نطاق المستخدم. تُحسب مرة واحدة لكل استعلام
create function app_branch_ids() returns integer[] language sql stable
  as $$ select case app_scope()
    when 'branch' then array[app_branch_id()]
    when 'region' then array(select b.id from branches b where b.region_id = app_region_id())
    else '{}'::integer[] end $$;
--> statement-breakpoint

-- ─── الشركة: الأقاليم والفروع والمحطات ───
alter table regions enable row level security;
--> statement-breakpoint
create policy regions_read on regions for select
  using ((select app_sees_all()) or id = (select app_region_id()));
--> statement-breakpoint
create policy regions_insert on regions for insert with check ((select app_can_for_company('branches.write')));
--> statement-breakpoint
create policy regions_update on regions for update using ((select app_can_for_company('branches.write')));
--> statement-breakpoint
alter table branches enable row level security;
--> statement-breakpoint
create policy branches_read on branches for select using (
  (select app_sees_all())
  or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  or ((select app_scope()) = 'branch' and id = (select app_branch_id()))
);
--> statement-breakpoint
alter table parties enable row level security;
--> statement-breakpoint
create policy parties_read on parties for select using ((select app_scope()) is not null);
--> statement-breakpoint
insert into parties (name, kind) values ('ذهب اكسبرس', 'company');
--> statement-breakpoint
alter table branch_ownerships enable row level security;
--> statement-breakpoint
create policy branch_ownerships_read on branch_ownerships for select using (
  exists (select 1 from branches b where b.id = branch_id)
);
--> statement-breakpoint
create policy branch_ownerships_insert on branch_ownerships for insert
  with check ((select app_can_for_company('branches.write')));
--> statement-breakpoint
create policy branches_insert on branches for insert with check ((select app_can_for_company('branches.write')));
--> statement-breakpoint
create policy branches_update on branches for update using ((select app_can_for_company('branches.write')));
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
  (select app_can_for_company('stations.write'))
  or ((select app_can('stations.write')) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint

-- ─── الأدوار والأقسام الاختيارية: يقرؤها الجميع وتديرها الإدارة العامة ───
alter table roles enable row level security;
--> statement-breakpoint
create policy roles_read on roles for select using (true);
--> statement-breakpoint
create policy roles_insert on roles for insert
  with check ((select app_can_for_company('system.manage')));
--> statement-breakpoint
create policy roles_update on roles for update
  using ((select app_can_for_company('system.manage')));
--> statement-breakpoint
alter table role_scopes enable row level security;
--> statement-breakpoint
create policy role_scopes_read on role_scopes for select using (true);
--> statement-breakpoint
create policy role_scopes_write on role_scopes for all
  using ((select app_can_for_company('system.manage')));
--> statement-breakpoint
alter table module_switches enable row level security;
--> statement-breakpoint
create policy module_switches_read on module_switches for select using (true);
--> statement-breakpoint
create policy module_switches_write on module_switches for all
  using ((select app_can_for_company('system.manage')));
--> statement-breakpoint

-- ─── المستخدمون: القراءة أوسع من الكتابة ───
alter table users enable row level security;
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

-- ─── الدخول: للنظام وحده ───
alter table user_secrets enable row level security;
--> statement-breakpoint
create policy user_secrets_system on user_secrets for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table sessions enable row level security;
--> statement-breakpoint
create policy sessions_system on sessions for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table recovery_codes enable row level security;
--> statement-breakpoint
create policy recovery_codes_system on recovery_codes for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table known_devices enable row level security;
--> statement-breakpoint
create policy known_devices_system on known_devices for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table login_throttle enable row level security;
--> statement-breakpoint
create policy login_throttle_system on login_throttle for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table rate_counters enable row level security;
--> statement-breakpoint
create policy rate_counters_system on rate_counters for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table processed_requests enable row level security;
--> statement-breakpoint
create policy processed_requests_own on processed_requests for all
  using ((select app_scope()) = 'system' or actor_id = (select app_user_id()));
--> statement-breakpoint

-- ─── سجل التغييرات ───
alter table audit_log enable row level security;
--> statement-breakpoint
create policy audit_read on audit_log for select using (
  (select app_may(array['audit.read'])) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  )
);
--> statement-breakpoint
-- لا يكتب أحد في السجل باسم غيره أو في سجل فرع آخر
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

-- ─── التجار والمناطق والأسعار ───
alter table merchants enable row level security;
--> statement-breakpoint
-- التاجر يراه فرعه، وكل فرع فيه متجر له
create function app_served_merchants() returns integer[] language sql stable
  security definer set search_path = public
  as $$ select coalesce(array_agg(distinct merchant_id), '{}') from stores
    where branch_id = any (app_branch_ids()) $$;
--> statement-breakpoint
create policy merchants_read on merchants for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and (
    branch_id = any ((select app_branch_ids())::integer[])
    or id = any ((select app_served_merchants())::integer[])
  ))
);
--> statement-breakpoint
create policy merchants_write on merchants for all using (
  (select app_can_for_company('merchants.write'))
  or ((select app_can('merchants.write')) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
alter table stores enable row level security;
--> statement-breakpoint
create policy stores_read on stores for select using (
  exists (select 1 from merchants m where m.id = merchant_id)
);
--> statement-breakpoint
create policy stores_insert on stores for insert with check (
  (select app_can_for_company('merchants.write'))
  or ((select app_can('merchants.write')) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy stores_update on stores for update using (
  (select app_can_for_company('merchants.write'))
  or ((select app_can('merchants.write')) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
-- أسعار التاجر سرية: يراها من يحق له رؤية الأسعار في فرع التاجر أو فوقه
alter table agreements enable row level security;
--> statement-breakpoint
create policy agreements_read on agreements for select using (
  (select app_can('prices.read')) and exists (select 1 from merchants m where m.id = merchant_id)
);
--> statement-breakpoint
create policy agreements_insert on agreements for insert with check (
  (select app_can('agreements.propose')) and status = 'pending'
  and prepared_by = (select app_user_id())
  and ((select app_sees_all())
    or exists (select 1 from merchants m
      where m.id = merchant_id and m.branch_id = any ((select app_branch_ids())::integer[]))
    or exists (select 1 from stores s
      where s.id = store_id and s.branch_id = any ((select app_branch_ids())::integer[])))
);
--> statement-breakpoint
create policy agreements_decide on agreements for update using (
  (select app_can_for_company('prices.write'))
  or ((select app_can('agreements.approve')) and exists (
    select 1 from merchants m
    where m.id = merchant_id and m.branch_id = any ((select app_branch_ids())::integer[])
  ))
);
--> statement-breakpoint
-- ومن أعدّه يسحبه، ولو كان التاجر يتبع فرعاً آخر
create policy agreements_withdraw on agreements for update
  using (status = 'pending' and prepared_by = (select app_user_id()))
  with check (status = 'rejected' and prepared_by = (select app_user_id()));
--> statement-breakpoint
alter table agreement_rates enable row level security;
--> statement-breakpoint
create policy agreement_rates_read on agreement_rates for select using (
  exists (select 1 from agreements a where a.id = agreement_id)
);
--> statement-breakpoint
create policy agreement_rates_insert on agreement_rates for insert with check (
  exists (select 1 from agreements a
    where a.id = agreement_id and a.status = 'pending' and a.prepared_by = (select app_user_id()))
);
--> statement-breakpoint
alter table price_list_links enable row level security;
--> statement-breakpoint
create policy price_list_links_read on price_list_links for select using (
  (select app_can('prices.read')) and exists (select 1 from merchants m where m.id = merchant_id)
);
--> statement-breakpoint
create policy price_list_links_request on price_list_links for insert with check (
  (select app_can_for_company('prices.write')) and status = 'pending'
  and prepared_by = (select app_user_id())
);
--> statement-breakpoint
create policy price_list_links_decide on price_list_links for update using (
  (select app_can_for_company('prices.write'))
  or ((select app_can('agreements.approve')) and exists (
    select 1 from merchants m
    where m.id = merchant_id and m.branch_id = any ((select app_branch_ids())::integer[])
  ))
);
--> statement-breakpoint
alter table areas enable row level security;
--> statement-breakpoint
create policy areas_read on areas for select using ((select app_scope()) is not null);
--> statement-breakpoint
create policy areas_insert on areas for insert with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint
create policy areas_update on areas for update using ((select app_can_for_company('prices.write')));
--> statement-breakpoint
alter table price_lists enable row level security;
--> statement-breakpoint
create policy price_lists_read on price_lists for select
  using ((select app_sees_all()) or (select app_is_staff()));
--> statement-breakpoint
create policy price_lists_insert on price_lists for insert with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint
alter table prices enable row level security;
--> statement-breakpoint
create policy prices_read on prices for select using (
  (select app_sees_all())
  or (select app_is_staff())
);
--> statement-breakpoint
create policy prices_insert on prices for insert with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint
alter table price_requests enable row level security;
--> statement-breakpoint
create policy price_requests_read on price_requests for select using ((select app_can('prices.read')));
--> statement-breakpoint
create policy price_requests_insert on price_requests for insert with check (
  (select app_can_for_company('prices.write')) and status = 'pending'
  and prepared_by = (select app_user_id())
);
--> statement-breakpoint
create policy price_requests_decide on price_requests for update
  using ((select app_can_for_company('prices.write')));
--> statement-breakpoint
alter table price_floors enable row level security;
--> statement-breakpoint
create policy price_floors_read on price_floors for select using ((select app_can('prices.read')));
--> statement-breakpoint
create policy price_floors_insert on price_floors for insert with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint
create policy price_floors_update on price_floors for update using ((select app_can_for_company('prices.write')));
--> statement-breakpoint
alter table fee_shares enable row level security;
--> statement-breakpoint
create policy fee_shares_read on fee_shares for select
  using ((select app_sees_all()) or (select app_is_staff()));
--> statement-breakpoint
create policy fee_shares_insert on fee_shares for insert with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint

-- ─── الشحنات ───
-- الشحنة يراها فرع المصدر، وفرع الوجهة، والفرع الموجودة فيه، والفرع القادمة إليه
alter table shipments enable row level security;
--> statement-breakpoint
create policy shipments_read on shipments for select using (
  (select app_may(array['shipments.read', 'shipments.carry', 'shipments.store'])) and (
    (select app_sees_all())
    or origin_branch_id = any ((select app_branch_ids())::integer[])
    or destination_branch_id = any ((select app_branch_ids())::integer[])
    or current_branch_id = any ((select app_branch_ids())::integer[])
    or next_branch_id = any ((select app_branch_ids())::integer[])
  )
);
--> statement-breakpoint
create policy shipments_insert on shipments for insert with check (
  (select app_may(array['shipments.write'])) and (
    (select app_sees_all()) or origin_branch_id = any ((select app_branch_ids())::integer[])
  )
);
--> statement-breakpoint
create policy shipments_update on shipments for update using (
  (select app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry', 'shipments.store',
    'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver'])) and (
    (select app_sees_all())
    or origin_branch_id = any ((select app_branch_ids())::integer[])
    or destination_branch_id = any ((select app_branch_ids())::integer[])
    or current_branch_id = any ((select app_branch_ids())::integer[])
    or next_branch_id = any ((select app_branch_ids())::integer[])
  )
);
--> statement-breakpoint
-- من ينقل الشحنة أو يسلّمها يغيّر حالتها، ولا يغيّر مبلغها. وتصحيح المنطقة يغيّر أجرتها.
-- مالك القاعدة بلا نطاق، وهو من ينفذ الترحيلات والبيانات التجريبية
create function guard_shipment_amounts() returns trigger language plpgsql as $$
begin
  if app_scope() is null then return new; end if;
  if (old.cod_amount, old.declared_value) is distinct from (new.cod_amount, new.declared_value)
    and not app_may(array['shipments.write']) then
    raise exception 'not allowed to change the amount of shipment %', old.number;
  end if;
  -- صاحب الشحنة هو صاحب مالها
  if (old.merchant_id, old.store_id) is distinct from (new.merchant_id, new.store_id)
    and not app_may(array['shipments.write']) then
    raise exception 'not allowed to change the owner of shipment %', old.number;
  end if;
  if (old.fee, old.destination_share) is distinct from (new.fee, new.destination_share)
    and not app_may(array['shipments.write', 'shipments.follow_up']) then
    raise exception 'not allowed to change the fee of shipment %', old.number;
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger shipments_guard_amounts
  before update of merchant_id, store_id, cod_amount, declared_value, fee, destination_share
  on shipments
  for each row execute function guard_shipment_amounts();
--> statement-breakpoint
alter table shipment_events enable row level security;
--> statement-breakpoint
create policy shipment_events_read on shipment_events for select using (
  ((select app_sees_all()) and (select app_may(array['shipments.read'])))
  or exists (select 1 from shipments s where s.id = shipment_id)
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

-- ─── ما يُسمح لحساب التطبيق. لا يملك حذف أي سجل أعمال ───
grant usage on schema public to dahab_app;
--> statement-breakpoint
grant select, insert, update on
  regions, branches, stations, users, user_secrets, merchants, stores, agreements, price_list_links, price_requests, price_floors, areas, shipments, roles,
  module_switches to dahab_app;
--> statement-breakpoint
-- الأسعار والأحداث والسجل لا تُعدَّل بعد إضافتها
grant select, insert on branch_ownerships, price_lists, prices, agreement_rates, fee_shares, shipment_events, audit_log to dahab_app;
--> statement-breakpoint
grant select, insert, delete on role_scopes to dahab_app;
--> statement-breakpoint
-- ما ينتهي عمره يُحذف
grant select, insert, update, delete on
  sessions, known_devices, recovery_codes, login_throttle, rate_counters, processed_requests
  to dahab_app;
--> statement-breakpoint
grant select on parties, branch_directory, branch_days to dahab_app;
