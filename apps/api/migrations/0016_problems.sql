CREATE TABLE "case_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "case_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"case_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "compensation_steps" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "compensation_steps_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"compensation_id" integer NOT NULL,
	"step" text NOT NULL,
	"round" smallint NOT NULL,
	"amount" bigint,
	"actor_id" uuid,
	"actor_name" text,
	"actor_scope" text,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compensations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "compensations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"case_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"merchant_id" integer NOT NULL,
	"merchant_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"reason" text NOT NULL,
	"basis" text NOT NULL,
	"amount" bigint,
	"paid_amount" bigint DEFAULT 0 NOT NULL,
	"is_mass" boolean DEFAULT false NOT NULL,
	"involves_manager" boolean DEFAULT false NOT NULL,
	"note" text NOT NULL,
	"proposed_by" uuid,
	"proposed_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"needed_scope" text NOT NULL,
	"needed_people" smallint NOT NULL,
	"round" smallint DEFAULT 0 NOT NULL,
	"approved_at" timestamp with time zone,
	"pay_by" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "compensations_amount" CHECK ("compensations"."amount" > 0 or "compensations"."status" in ('proposed', 'rejected')),
	CONSTRAINT "compensations_paid" CHECK (("compensations"."paid_at" is null) = ("compensations"."paid_amount" = 0)
        and ("compensations"."paid_amount" > 0 or "compensations"."status" not in ('paid', 'taken_back')))
);
--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "cases_subject";--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "cases_closed";--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "held_by_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "opened_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "opened_by_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "merchant_id" integer;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "other_branch_id" integer;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "stage" text DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "level" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "owner_name" text;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "due_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "waiting_for" text;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "waiting_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "is_private" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "held_by_case_id" integer;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensation_steps" ADD CONSTRAINT "compensation_steps_compensation_id_compensations_id_fk" FOREIGN KEY ("compensation_id") REFERENCES "public"."compensations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensation_steps" ADD CONSTRAINT "compensation_steps_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensations" ADD CONSTRAINT "compensations_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensations" ADD CONSTRAINT "compensations_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensations" ADD CONSTRAINT "compensations_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensations" ADD CONSTRAINT "compensations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensations" ADD CONSTRAINT "compensations_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_events_case_idx" ON "case_events" USING btree ("case_id","id");--> statement-breakpoint
CREATE INDEX "compensation_steps_idx" ON "compensation_steps" USING btree ("compensation_id","id");--> statement-breakpoint
CREATE INDEX "compensations_case_idx" ON "compensations" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "compensations_one_live" ON "compensations" USING btree ("shipment_id",("reason" in ('delay', 'fee'))) WHERE "compensations"."status" not in ('rejected', 'taken_back');--> statement-breakpoint
CREATE INDEX "compensations_waiting_idx" ON "compensations" USING btree ("branch_id","id") WHERE "compensations"."status" in ('proposed', 'objected');--> statement-breakpoint
CREATE INDEX "compensations_pay_idx" ON "compensations" USING btree ("pay_by") WHERE "compensations"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "compensations_month_idx" ON "compensations" USING btree ("branch_id","approved_at");--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_other_branch_id_branches_id_fk" FOREIGN KEY ("other_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cases_other_branch_idx" ON "cases" USING btree ("other_branch_id","id") WHERE "cases"."other_branch_id" is not null;--> statement-breakpoint
CREATE INDEX "cases_shipment_idx" ON "cases" USING btree ("shipment_id") WHERE "cases"."shipment_id" is not null;--> statement-breakpoint
CREATE INDEX "cases_due_idx" ON "cases" USING btree ("due_at","id") WHERE "cases"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "cases_owner_idx" ON "cases" USING btree ("owner_id") WHERE "cases"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "cases_opened_idx" ON "cases" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "merchant_dues_held_idx" ON "merchant_dues" USING btree ("held_by_case_id") WHERE "merchant_dues"."held_by_case_id" is not null;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_waiting" CHECK (("cases"."stage" = 'waiting') = ("cases"."waiting_since" is not null)
        and ("cases"."stage" = 'waiting') = ("cases"."waiting_for" is not null));--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_subject" CHECK (num_nonnulls("cases"."closing_id", "cases"."transfer_id", "cases"."box_check_id")
          = (case when "cases"."kind" = 'cash_shortage'
            or ("cases"."kind" = 'cash_surplus' and "cases"."shipment_id" is null) then 1 else 0 end)
        and ("cases"."kind" <> 'missing' or "cases"."shipment_id" is not null)
        and ("cases"."kind" <> 'cash_shortage' or "cases"."shipment_id" is null));--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_closed" CHECK (("cases"."closed_at" is null) = ("cases"."outcome" is null)
        and ("cases"."closed_at" is null) = ("cases"."stage" <> 'closed'));--> statement-breakpoint

-- ─── القضايا المفتوحة قبل هذا الترحيل ───
update cases set stage = case when closed_at is null then 'open' else 'closed' end,
  level = case when kind = 'cash_surplus' then 0 else 1 end,
  due_at = date_trunc('milliseconds', created_at) + interval '1 day';
--> statement-breakpoint
insert into case_events (case_id, created_at, kind, actor_id, actor_name, note)
  select id, created_at, 'opened', opened_by, opened_by_name, note from cases;
--> statement-breakpoint
insert into case_events (case_id, created_at, kind, actor_id, note)
  select id, closed_at, 'closed', closed_by, decision_note from cases where closed_at is not null;
--> statement-breakpoint

-- ─── من يرى القضية ───
-- الخاصة للإدارة والمدقق، والشكوى لا يراها من هي عليه. كل كتابة من الخدمة بعد فحوصها
drop policy cases_read on cases;
--> statement-breakpoint
create policy cases_read on cases for select using (
  (app_in_branch(branch_id) or app_in_branch(other_branch_id))
  and (not is_private or (select app_sees_all()))
  and (kind <> 'complaint' or held_by_id is distinct from (select app_user_id()))
);
--> statement-breakpoint
drop policy cases_insert on cases;
--> statement-breakpoint
create policy cases_insert on cases for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
alter table case_events enable row level security;
--> statement-breakpoint
create policy case_events_read on case_events for select
  using (exists (select 1 from cases c where c.id = case_id));
--> statement-breakpoint
create policy case_events_add on case_events for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger case_events_no_change before update or delete on case_events
  for each statement execute function is_append_only();
--> statement-breakpoint
alter table compensations enable row level security;
--> statement-breakpoint
create policy compensations_read on compensations for select
  using (exists (select 1 from cases c where c.id = case_id));
--> statement-breakpoint
create policy compensations_add on compensations for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy compensations_change on compensations for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table compensation_steps enable row level security;
--> statement-breakpoint
create policy compensation_steps_read on compensation_steps for select
  using (exists (select 1 from compensations c where c.id = compensation_id));
--> statement-breakpoint
create policy compensation_steps_add on compensation_steps for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger compensation_steps_no_change before update or delete on compensation_steps
  for each statement execute function is_append_only();
--> statement-breakpoint
grant select, insert, update on compensations to dahab_app;
--> statement-breakpoint
grant select, insert on case_events, compensation_steps to dahab_app;
--> statement-breakpoint

-- ─── ظهرت الشحنة ───
-- قد تظهر في فرع لا يرى القضية، فتُغلق من هنا. من لا يرى الشحنة لا يغلق شيئاً
drop function close_missing_case(bigint, text);
--> statement-breakpoint
create function close_found_case(p_shipment bigint, p_kind text) returns void
  language plpgsql security definer set search_path = public as $$
declare
  v_case integer;
begin
  if not app_may(array['shipments.carry', 'shipments.store', 'couriers.witness',
    'shipments.resolve', 'shipments.force_deliver']) then
    raise exception 'not allowed';
  end if;
  update cases set closed_at = now(), closed_by = app_user_id(), outcome = 'found',
    stage = 'closed', waiting_for = null, waiting_since = null
  where shipment_id = p_shipment and kind = p_kind and closed_at is null
  returning id into v_case;
  if v_case is not null then
    insert into case_events (case_id, kind, actor_id, actor_name)
    select v_case, 'closed', app_user_id(),
      (select u.full_name from users u where u.id = app_user_id());
  end if;
end $$;
--> statement-breakpoint
revoke all on function close_found_case(bigint, text) from public;
--> statement-breakpoint
grant execute on function close_found_case(bigint, text) to dahab_app;
--> statement-breakpoint

-- ─── مبلغ أوقفته قضية ───
create or replace view early_dues with (security_invoker = true) as
  select d.id, e.merchant_id, m.branch_id, d.amount
  from early_pays e
  join merchants m on m.id = e.merchant_id
  cross join lateral (
    select w.id, w.amount, sum(w.amount) over (order by w.at, w.id) as running
    from merchant_dues w
    where w.merchant_id = e.merchant_id and w.cash_at is null and w.void_at is null
      and w.payout_id is null and w.is_proven and w.amount > 0 and w.at >= e.starts_at
      and w.held_by_case_id is null
  ) d
  where e.status = 'active' and e.paused_at is null
    and (e.ends_at is null or e.ends_at > now())
    and d.running <= e.ceiling - early_pay_used(e.merchant_id);
--> statement-breakpoint

-- ─── ما وافقنا عليه لفرع في شهر ───
-- مدير الفرع يرى قضايا فرعه، والسقف يُحسب من كل تعويضاته ولو كانت في قضية خاصة
create function compensated_in_month(p_branch integer, p_except integer) returns bigint
  language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint from compensations
  where branch_id = p_branch and id <> p_except and status in ('approved', 'objected', 'paid')
    and approved_at >= date_trunc('month', now() at time zone 'Asia/Baghdad')
      at time zone 'Asia/Baghdad'
$$;
--> statement-breakpoint
revoke all on function compensated_in_month(integer, integer) from public;
--> statement-breakpoint
grant execute on function compensated_in_month(integer, integer) to dahab_app;
