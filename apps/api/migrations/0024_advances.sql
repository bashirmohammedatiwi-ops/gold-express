CREATE TABLE "advance_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "advance_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"advance_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"amount" bigint,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "advance_terms" (
	"merchant_id" integer PRIMARY KEY NOT NULL,
	"ceiling" bigint
);
--> statement-breakpoint
CREATE TABLE "advances" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "advances_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"merchant_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"amount" bigint NOT NULL,
	"repaid" bigint DEFAULT 0 NOT NULL,
	"written_off" bigint DEFAULT 0 NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_by_name" text NOT NULL,
	"request_note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decision_note" text,
	"pay_by" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"paid_by" uuid,
	"paid_by_name" text,
	"receiver_name" text,
	"paper" text,
	"full_from" timestamp with time zone,
	"full_reason" text,
	"checked_at" timestamp with time zone,
	"case_id" integer,
	"ended_at" timestamp with time zone,
	CONSTRAINT "advances_other_person" CHECK ("advances"."decided_by" <> "advances"."requested_by"),
	CONSTRAINT "advances_other_payer" CHECK ("advances"."paid_by" <> "advances"."decided_by"),
	CONSTRAINT "advances_sums" CHECK ("advances"."repaid" >= 0 and "advances"."written_off" >= 0 and "advances"."repaid" + "advances"."written_off" <= "advances"."amount"),
	CONSTRAINT "advances_ended" CHECK ("advances"."status" not in ('repaid', 'written_off') or "advances"."repaid" + "advances"."written_off" = "advances"."amount"),
	CONSTRAINT "advances_paid" CHECK ("advances"."status" not in ('open', 'repaid', 'written_off')
        or ("advances"."paid_at" is not null and "advances"."paper" is not null and "advances"."full_from" is not null))
);
--> statement-breakpoint
CREATE TABLE "company_limits" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "company_limits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"set_by" uuid NOT NULL,
	"set_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- حد «عند التسليم» ينتقل بتاريخه إلى جدول حدود الشركة كلها
insert into company_limits (kind, amount, set_by, set_by_name, created_at)
  select 'early_pay', amount, set_by, set_by_name, created_at from early_pay_limits order by id;--> statement-breakpoint
DROP TABLE "early_pay_limits" CASCADE;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "advance_id" integer;--> statement-breakpoint
ALTER TABLE "advance_events" ADD CONSTRAINT "advance_events_advance_id_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."advances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_events" ADD CONSTRAINT "advance_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_terms" ADD CONSTRAINT "advance_terms_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_limits" ADD CONSTRAINT "company_limits_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "advance_events_advance_idx" ON "advance_events" USING btree ("advance_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "advances_one_live" ON "advances" USING btree ("merchant_id") WHERE "advances"."status" in ('requested', 'approved', 'open');--> statement-breakpoint
CREATE INDEX "advances_status_idx" ON "advances" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "advances_merchant_idx" ON "advances" USING btree ("merchant_id","id");--> statement-breakpoint
CREATE INDEX "company_limits_kind_idx" ON "company_limits" USING btree ("kind","id");--> statement-breakpoint

-- ─── من يرى ماذا: السلفة لمن يطلبها أو يقررها أو يصرفها في فرع التاجر. والكتابة للنظام بعد فحص الحق ───
alter table company_limits enable row level security;
--> statement-breakpoint
create policy company_limits_read on company_limits for select using ((select app_sees_all()));
--> statement-breakpoint
create policy company_limits_add on company_limits for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger company_limits_no_change before update or delete on company_limits
  for each row execute function is_append_only();
--> statement-breakpoint
grant select, insert on company_limits to dahab_app;
--> statement-breakpoint
alter table advance_terms enable row level security;
--> statement-breakpoint
create policy advance_terms_all on advance_terms for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on advance_terms to dahab_app;
--> statement-breakpoint
alter table advances enable row level security;
--> statement-breakpoint
create policy advances_read on advances for select using (
  (select app_scope()) = 'system'
  or ((select app_may(array['advances.request', 'advances.decide', 'payouts.prepare', 'money.read']))
    and ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])))
);
--> statement-breakpoint
create policy advances_add on advances for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy advances_change on advances for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on advances to dahab_app;
--> statement-breakpoint
alter table advance_events enable row level security;
--> statement-breakpoint
create policy advance_events_read on advance_events for select
  using (exists (select 1 from advances a where a.id = advance_id));
--> statement-breakpoint
create policy advance_events_add on advance_events for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger advance_events_no_change before update or delete on advance_events
  for each row execute function is_append_only();
--> statement-breakpoint
grant select, insert on advance_events to dahab_app;
--> statement-breakpoint

-- ─── السلفة لا تجتمع مع «عند التسليم»: ما دامت مفتوحة ينتظر كل جديد نقده ───
-- يُقرأ بصلاحية صاحبه، لأن من يرى حساب التاجر قد لا يرى سلفته
create function has_open_advance(p_merchant integer) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from advances where merchant_id = p_merchant and status = 'open')
$$;
--> statement-breakpoint
create or replace view early_dues with (security_invoker = true) as
  select d.id, e.merchant_id, m.branch_id, d.amount
  from early_pays e
  join merchants m on m.id = e.merchant_id
  cross join lateral (
    select w.id, w.amount, sum(w.amount) over (order by w.at, w.id) as running
    from merchant_dues w
    where w.merchant_id = e.merchant_id and w.cash_at is null and w.void_at is null
      and w.payout_id is null and w.is_proven and w.amount > 0 and w.at >= e.starts_at
  ) d
  where e.status = 'active' and e.paused_at is null
    and (e.ends_at is null or e.ends_at > now())
    and d.running <= e.ceiling - early_pay_used(e.merchant_id)
    and not has_open_advance(e.merchant_id);
