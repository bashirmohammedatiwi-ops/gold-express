CREATE TABLE "early_pay_limits" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "early_pay_limits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"amount" bigint NOT NULL,
	"set_by" uuid NOT NULL,
	"set_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "early_pays" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "early_pays_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"ceiling" bigint NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_by_name" text NOT NULL,
	"request_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"starts_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"pause_reason" text,
	"resumed_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"end_note" text,
	CONSTRAINT "early_pays_other_person" CHECK ("early_pays"."decided_by" <> "early_pays"."requested_by"),
	CONSTRAINT "early_pays_starts" CHECK ("early_pays"."status" <> 'active' or "early_pays"."starts_at" is not null),
	CONSTRAINT "early_pays_paused" CHECK (("early_pays"."paused_at" is null) = ("early_pays"."pause_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "merchant_debts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_debts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"since" timestamp with time zone DEFAULT now() NOT NULL,
	"until" timestamp with time zone
);
--> statement-breakpoint
DROP INDEX "merchant_dues_merchant_idx";--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "is_proven" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "replaces_id" integer;--> statement-breakpoint
ALTER TABLE "early_pay_limits" ADD CONSTRAINT "early_pay_limits_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "early_pays" ADD CONSTRAINT "early_pays_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "early_pays" ADD CONSTRAINT "early_pays_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "early_pays" ADD CONSTRAINT "early_pays_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_debts" ADD CONSTRAINT "merchant_debts_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "early_pays_status_idx" ON "early_pays" USING btree ("status","id");--> statement-breakpoint
CREATE UNIQUE INDEX "early_pays_one_request" ON "early_pays" USING btree ("merchant_id") WHERE "early_pays"."status" = 'requested';--> statement-breakpoint
CREATE UNIQUE INDEX "early_pays_one_active" ON "early_pays" USING btree ("merchant_id") WHERE "early_pays"."status" = 'active';--> statement-breakpoint
CREATE INDEX "merchant_debts_merchant_idx" ON "merchant_debts" USING btree ("merchant_id","since");--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_debts_one_open" ON "merchant_debts" USING btree ("merchant_id") WHERE "merchant_debts"."until" is null;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_replaces_id_payouts_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_dues_waiting_idx" ON "merchant_dues" USING btree ("merchant_id","at","id") WHERE "merchant_dues"."cash_at" is null and "merchant_dues"."void_at" is null;--> statement-breakpoint
CREATE INDEX "merchant_dues_debts_idx" ON "merchant_dues" USING btree ("merchant_id") WHERE "merchant_dues"."amount" < 0 and "merchant_dues"."paid_at" is null and "merchant_dues"."void_at" is null;--> statement-breakpoint
CREATE INDEX "merchant_dues_merchant_idx" ON "merchant_dues" USING btree ("merchant_id","id");--> statement-breakpoint

-- ─── الوصول ───
-- يرى ما يخص تاجره من يرى التاجر، ولا يكتبه إلا الخادم بعد فحص الخطوة
alter table early_pays enable row level security;
--> statement-breakpoint
create policy early_pays_read on early_pays for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and exists (select 1 from merchants m where m.id = merchant_id))
);
--> statement-breakpoint
create policy early_pays_write on early_pays for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table merchant_debts enable row level security;
--> statement-breakpoint
create policy merchant_debts_all on merchant_debts for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table early_pay_limits enable row level security;
--> statement-breakpoint
create policy early_pay_limits_read on early_pay_limits for select using ((select app_sees_all()));
--> statement-breakpoint
create policy early_pay_limits_append on early_pay_limits for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on early_pays, merchant_debts to dahab_app;
--> statement-breakpoint
grant select, insert on early_pay_limits to dahab_app;
--> statement-breakpoint

-- ─── السقف ───
-- المحسوب منه: ما دُفع أو حُجز ولم يصل نقده، وما زادت به الخصومات على ماله الجاهز
create function early_pay_used(p_merchant integer) returns bigint language sql stable as $$
  select (
    select coalesce(sum(amount), 0) from merchant_dues
    where merchant_id = p_merchant and cash_at is null and void_at is null
      and (payout_id is not null or paid_at is not null)
  )::bigint + (
    select greatest(0, -coalesce(sum(amount), 0)) from merchant_dues
    where merchant_id = p_merchant and cash_at is not null and void_at is null
      and paid_at is null and payout_id is null
  )::bigint
$$;
--> statement-breakpoint
-- الأقدم تسليماً أولاً وبالتراكم: ما بعد أول شحنة لا يسعها السقف ينتظر نقده
create view early_dues with (security_invoker = true) as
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
    and d.running <= e.ceiling - early_pay_used(e.merchant_id);
--> statement-breakpoint
grant select on early_dues to dahab_app;
