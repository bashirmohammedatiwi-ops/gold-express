-- عزل الفروع داخل قاعدة البيانات، حتى لو نسي الكود شرطاً في استعلام.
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
-- system: عمليات الدخول قبل معرفة المستخدم. company: من نطاقه الشركة كلها.
create function app_sees_all() returns boolean language sql stable
  as $$ select coalesce(app_scope() in ('company', 'system'), false) $$;
--> statement-breakpoint

alter table regions enable row level security;
--> statement-breakpoint
create policy regions_read on regions for select
  using ((select app_sees_all()) or id = (select app_region_id()));
--> statement-breakpoint
create policy regions_insert on regions for insert with check ((select app_sees_all()));
--> statement-breakpoint
create policy regions_update on regions for update
  using ((select app_sees_all())) with check ((select app_sees_all()));
--> statement-breakpoint

alter table branches enable row level security;
--> statement-breakpoint
create policy branches_read on branches for select using (
  (select app_sees_all())
  or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  or ((select app_scope()) = 'branch' and id = (select app_branch_id()))
);
--> statement-breakpoint
create policy branches_insert on branches for insert with check ((select app_sees_all()));
--> statement-breakpoint
create policy branches_update on branches for update
  using ((select app_sees_all())) with check ((select app_sees_all()));
--> statement-breakpoint

alter table users enable row level security;
--> statement-breakpoint
create policy users_in_scope on users for all
  using (
    (select app_sees_all())
    or id = (select app_user_id())
    or ((select app_scope()) = 'region' and (
      region_id = (select app_region_id())
      or branch_id in (select b.id from branches b where b.region_id = (select app_region_id()))
    ))
    or ((select app_scope()) = 'branch' and branch_id = (select app_branch_id()))
  );
--> statement-breakpoint

alter table sessions enable row level security;
--> statement-breakpoint
create policy sessions_of_visible_users on sessions for all
  using ((select app_sees_all()) or user_id in (select u.id from users u));
--> statement-breakpoint

alter table recovery_codes enable row level security;
--> statement-breakpoint
create policy recovery_codes_of_visible_users on recovery_codes for all
  using ((select app_sees_all()) or user_id in (select u.id from users u));
--> statement-breakpoint

alter table audit_log enable row level security;
--> statement-breakpoint
create policy audit_read on audit_log for select using (
  (select app_sees_all())
  or ((select app_scope()) = 'region' and (
    region_id = (select app_region_id())
    or branch_id in (select b.id from branches b where b.region_id = (select app_region_id()))
  ))
  or ((select app_scope()) = 'branch' and branch_id = (select app_branch_id()))
);
--> statement-breakpoint
create policy audit_append on audit_log for insert with check ((select app_scope()) is not null);
--> statement-breakpoint

-- سجل التغييرات للإضافة فقط، حتى على مالك القاعدة
create function audit_log_is_append_only() returns trigger language plpgsql
  as $$ begin raise exception 'audit_log is append-only'; end $$;
--> statement-breakpoint
create trigger audit_log_no_change before update or delete or truncate on audit_log
  for each statement execute function audit_log_is_append_only();
--> statement-breakpoint

-- لا يملك حساب التطبيق حذف أي سجل أعمال
grant usage on schema public to dahab_app;
--> statement-breakpoint
grant select, insert, update on regions, branches, users, sessions to dahab_app;
--> statement-breakpoint
grant select, insert, update, delete on recovery_codes, login_throttle to dahab_app;
--> statement-breakpoint
grant select, insert on audit_log to dahab_app;
