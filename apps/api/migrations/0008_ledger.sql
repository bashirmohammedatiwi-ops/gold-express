CREATE TABLE "accounts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "accounts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"branch_id" integer,
	"user_id" uuid,
	"merchant_id" integer,
	"currency" text DEFAULT 'IQD' NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "accounts_box_not_negative" CHECK ("accounts"."kind" <> 'cash_box' or "accounts"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" bigint GENERATED ALWAYS AS IDENTITY (sequence name "ledger_entries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"branch_id" integer,
	"shipment_id" bigint,
	"document_id" integer,
	"actor_id" uuid,
	"actor_name" text,
	"note" text,
	CONSTRAINT "ledger_entries_id_at_pk" PRIMARY KEY("id","at")
) PARTITION BY RANGE ("at");
--> statement-breakpoint
CREATE TABLE "ledger_lines" (
	"entry_id" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"position" smallint NOT NULL,
	"account_id" integer NOT NULL,
	"amount" bigint NOT NULL,
	CONSTRAINT "ledger_lines_entry_id_at_position_pk" PRIMARY KEY("entry_id","at","position"),
	CONSTRAINT "ledger_lines_not_zero" CHECK ("ledger_lines"."amount" <> 0)
) PARTITION BY RANGE ("at");
--> statement-breakpoint
CREATE TABLE "merchant_dues" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_dues_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"merchant_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"amount" bigint NOT NULL,
	"cash" bigint DEFAULT 0 NOT NULL,
	"fee" bigint DEFAULT 0 NOT NULL,
	"commission" bigint DEFAULT 0 NOT NULL,
	"courier_id" uuid,
	"cash_at" timestamp with time zone,
	"void_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "commission" bigint;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "takes_commission_at_closing" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_lines" ADD CONSTRAINT "ledger_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_idx" ON "accounts" USING btree ("user_id") WHERE "accounts"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "accounts_merchant_idx" ON "accounts" USING btree ("merchant_id") WHERE "accounts"."merchant_id" is not null;--> statement-breakpoint
CREATE INDEX "accounts_branch_idx" ON "accounts" USING btree ("branch_id","kind");--> statement-breakpoint
CREATE INDEX "ledger_entries_branch_idx" ON "ledger_entries" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "ledger_entries_shipment_idx" ON "ledger_entries" USING btree ("shipment_id") WHERE "ledger_entries"."shipment_id" is not null;--> statement-breakpoint
CREATE INDEX "ledger_lines_account_idx" ON "ledger_lines" USING btree ("account_id","entry_id");--> statement-breakpoint
CREATE INDEX "merchant_dues_shipment_idx" ON "merchant_dues" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "merchant_dues_courier_cash_idx" ON "merchant_dues" USING btree ("courier_id") WHERE "merchant_dues"."cash_at" is null and "merchant_dues"."void_at" is null;--> statement-breakpoint
CREATE INDEX "merchant_dues_merchant_idx" ON "merchant_dues" USING btree ("merchant_id","id") WHERE "merchant_dues"."void_at" is null;--> statement-breakpoint

-- قراءة المال لمن يحق له، والكتابة في الدفتر للنظام وحده، بعد أن يفحص الكود حق المنفذ
alter table accounts enable row level security;
--> statement-breakpoint
create policy accounts_read on accounts for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or (branch_id is null and user_id is not null and exists (select 1 from users u where u.id = user_id))
    or (merchant_id is not null and exists (select 1 from merchants m where m.id = merchant_id))
  ))
);
--> statement-breakpoint
create policy accounts_insert on accounts for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy accounts_update on accounts for update using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table ledger_entries enable row level security;
--> statement-breakpoint
create policy ledger_entries_read on ledger_entries for select using (
  (select app_scope()) = 'system'
  or ((select app_can('money.read')) and (
    (select app_sees_all()) or branch_id = any ((select app_branch_ids())::integer[])
  ))
);
--> statement-breakpoint
create policy ledger_entries_append on ledger_entries for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
alter table ledger_lines enable row level security;
--> statement-breakpoint
create policy ledger_lines_read on ledger_lines for select using (
  (select app_scope()) = 'system'
  or exists (select 1 from ledger_entries e where e.id = entry_id and e.at = ledger_lines.at)
);
--> statement-breakpoint
create policy ledger_lines_append on ledger_lines for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
-- فرع التسليم يرى ما ينتظر نقده، وفرع محاسبة التاجر يرى حقه كله
alter table merchant_dues enable row level security;
--> statement-breakpoint
create policy merchant_dues_read on merchant_dues for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and (
    branch_id = any ((select app_branch_ids())::integer[])
    or exists (select 1 from merchants m where m.id = merchant_id)
  ))
);
--> statement-breakpoint
create policy merchant_dues_insert on merchant_dues for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy merchant_dues_update on merchant_dues for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint

-- ─── القيد: مجموعه صفر، وأرصدته تتحدث معه، ولا يتغير بعده ───
create trigger ledger_entries_no_change before update or delete or truncate on ledger_entries
  for each statement execute function is_append_only();
--> statement-breakpoint
create trigger ledger_lines_no_change before update or delete or truncate on ledger_lines
  for each statement execute function is_append_only();
--> statement-breakpoint
create table ledger_entries_other partition of ledger_entries default;
--> statement-breakpoint
alter table ledger_entries_other enable row level security;
--> statement-breakpoint
create table ledger_lines_other partition of ledger_lines default;
--> statement-breakpoint
alter table ledger_lines_other enable row level security;
--> statement-breakpoint
-- صاحب الحساب في نص واحد، فيُفهرس ولو كان بعضه فارغاً
create function account_key(p_kind text, p_branch integer, p_user uuid, p_merchant integer)
returns text language sql immutable as $$
  select concat_ws(':', p_kind, coalesce(p_branch, 0), coalesce(p_user::text, '-'),
    coalesce(p_merchant, 0)) $$;
--> statement-breakpoint
create unique index accounts_owner on accounts
  (account_key(kind, branch_id, user_id, merchant_id), currency);
--> statement-breakpoint
-- p_lines: [{kind, branch_id, user_id, merchant_id, amount}] والمدين موجب.
-- الحسابات تُقفل بترتيب أرقامها، فلا ينتظر قيدان أحدهما الآخر
create function post_entry(
  p_kind text, p_at timestamptz, p_branch integer, p_shipment bigint, p_document integer,
  p_actor uuid, p_actor_name text, p_note text, p_lines jsonb
) returns bigint language plpgsql as $$
declare
  entry bigint;
  total bigint;
begin
  select sum((line->>'amount')::bigint) into total from jsonb_array_elements(p_lines) line;
  if total is distinct from 0 then
    raise exception 'entry % does not balance: %', p_kind, total;
  end if;
  insert into accounts (kind, branch_id, user_id, merchant_id)
  select distinct l.kind, l.branch_id, l.user_id, l.merchant_id
  from jsonb_to_recordset(p_lines)
    as l(kind text, branch_id integer, user_id uuid, merchant_id integer)
  where not exists (
    select 1 from accounts a where account_key(a.kind, a.branch_id, a.user_id, a.merchant_id)
      = account_key(l.kind, l.branch_id, l.user_id, l.merchant_id)
  )
  order by l.kind, l.branch_id, l.user_id, l.merchant_id
  on conflict do nothing;

  -- القفل قبل أخذ الرقم، فأرقام قيود كل حساب بترتيب دخولها فيه ولا يتأخر رقم عن إقفال اليوم
  perform a.id from accounts a
  where account_key(a.kind, a.branch_id, a.user_id, a.merchant_id) = any (array(
    select account_key(l.kind, l.branch_id, l.user_id, l.merchant_id) from jsonb_to_recordset(p_lines)
      as l(kind text, branch_id integer, user_id uuid, merchant_id integer)))
  order by a.id for update;

  insert into ledger_entries (kind, at, branch_id, shipment_id, document_id, actor_id, actor_name, note)
  values (p_kind, p_at, p_branch, p_shipment, p_document, p_actor, p_actor_name, p_note)
  returning id into entry;

  with lines as materialized (
    select l.amount, account_key(l.kind, l.branch_id, l.user_id, l.merchant_id) as key,
      row_number() over () as position
    from jsonb_to_recordset(p_lines)
      as l(kind text, branch_id integer, user_id uuid, merchant_id integer, amount bigint)
  ), placed as materialized (
    select a.id as account_id, lines.position, lines.amount
    from lines join accounts a on account_key(a.kind, a.branch_id, a.user_id, a.merchant_id) = lines.key
  ), written as (
    insert into ledger_lines (entry_id, at, position, account_id, amount)
    select entry, p_at, position, account_id, amount from placed
  )
  update accounts a set balance = a.balance + change.amount
  from (select account_id, sum(amount) as amount from placed group by account_id) change
  where a.id = change.account_id;
  return entry;
end $$;
--> statement-breakpoint

-- الأقسام الشهرية تشمل الدفتر
create function partitioned_logs() returns text[] language sql immutable as $$
  select array['audit_log', 'shipment_events', 'ledger_entries', 'ledger_lines'] $$;
--> statement-breakpoint
create or replace function ensure_partitions(from_month date, months integer) returns void
  language plpgsql as $$
declare
  parent text;
  starts date;
  part text;
begin
  foreach parent in array partitioned_logs() loop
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
create or replace function partition_months_left() returns integer
  language sql stable as $$
  select coalesce(min(i) - 1, 36)::integer from generate_series(1, 36) i
  where exists (
    select 1 from unnest(partitioned_logs()) parent
    where to_regclass(parent || to_char(date_trunc('month', now()) + make_interval(months => i), '_YYYY_MM')) is null
  )
$$;
--> statement-breakpoint
grant select, insert, update on accounts, merchant_dues to dahab_app;
--> statement-breakpoint
grant select, insert on ledger_entries, ledger_lines to dahab_app;
--> statement-breakpoint
-- القيد يحتاج أجرة الراجع ولو كان منفذه لا يرى الأسعار
alter policy agreements_read on agreements using (
  (select app_may(array['prices.read'])) and exists (select 1 from merchants m where m.id = merchant_id)
);
