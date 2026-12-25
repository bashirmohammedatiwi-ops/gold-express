CREATE INDEX "cases_closed_idx" ON "cases" USING btree ("closed_at") WHERE "cases"."closed_at" is not null;--> statement-breakpoint
-- صلاحية القراءة نفسها، تُحسب مرة لكل طلب بدل مرة لكل صف. هذه الجداول تكبر كل يوم
create function app_staff_branches() returns integer[] language sql stable as $$
  select case when app_is_staff() then app_branch_ids() else '{}'::integer[] end
$$;--> statement-breakpoint
alter policy cases_read on cases using (
  ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
    or other_branch_id = any ((select app_staff_branches())::integer[]))
  and (not is_private or (select app_sees_all()))
  and (kind <> 'complaint' or held_by_id is distinct from (select app_user_id())));--> statement-breakpoint
alter policy tickets_read on tickets using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
  or ((select app_is_staff()) and opened_by = (select app_user_id())));--> statement-breakpoint
alter policy follow_ups_read on follow_ups using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]));--> statement-breakpoint
alter policy follow_ups_take on follow_ups using (
  (select app_may(array['shipments.follow_up']))
  and ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])));--> statement-breakpoint
alter policy follow_up_calls_read on follow_up_calls using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]));
