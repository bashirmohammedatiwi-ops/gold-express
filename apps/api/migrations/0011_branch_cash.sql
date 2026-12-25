CREATE TABLE "box_checks" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "box_checks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer,
	"owner_id" uuid NOT NULL,
	"owner_name" text NOT NULL,
	"expected" bigint NOT NULL,
	"last_entry_id" bigint NOT NULL,
	"counted" bigint NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "box_flags" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "box_flags_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"entry_id" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"flagged_by" uuid NOT NULL,
	"flagged_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"explanation" text,
	"explained_by" uuid,
	"explained_by_name" text,
	"cleared_at" timestamp with time zone,
	"cleared_by" uuid,
	"cleared_by_name" text,
	CONSTRAINT "box_flags_other_people" CHECK ("box_flags"."cleared_by" <> "box_flags"."explained_by")
);
--> statement-breakpoint
CREATE TABLE "branch_closings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "branch_closings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"day" date NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_by" uuid NOT NULL,
	"closed_by_name" text NOT NULL,
	"last_entry_id" bigint NOT NULL,
	"sums" jsonb NOT NULL,
	"absent" integer NOT NULL,
	"note" text,
	CONSTRAINT "branch_closings_day" UNIQUE("branch_id","day")
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "expenses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer,
	"category" text NOT NULL,
	"amount" bigint NOT NULL,
	"description" text NOT NULL,
	"receipt" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"paid_by" uuid,
	"paid_by_name" text,
	"paid_at" timestamp with time zone,
	"note" text,
	CONSTRAINT "expenses_positive" CHECK ("expenses"."amount" > 0),
	CONSTRAINT "expenses_other_people" CHECK ("expenses"."decided_by" is null or "expenses"."status" in ('rejected', 'cancelled')
        or ("expenses"."decided_by" <> "expenses"."prepared_by" and "expenses"."decided_by" is distinct from "expenses"."paid_by"))
);
--> statement-breakpoint
CREATE TABLE "cash_transfer_witnesses" (
	"transfer_id" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"user_name" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "cash_transfer_witnesses_transfer_id_user_id_pk" PRIMARY KEY("transfer_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "cash_transfers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cash_transfers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_by" uuid,
	"approved_by_name" text,
	"required" bigint,
	"sums" jsonb,
	"sender_id" uuid,
	"sender_name" text,
	"seal" text,
	"carrier_id" uuid,
	"carrier_name" text,
	"sent" bigint,
	"sent_at" timestamp with time zone,
	"receiver_id" uuid,
	"receiver_name" text,
	"received" bigint,
	"received_at" timestamp with time zone,
	"accepted_by" uuid,
	"accepted_by_name" text,
	"note" text,
	CONSTRAINT "cash_transfers_other_people" CHECK ("cash_transfers"."sender_id" <> "cash_transfers"."receiver_id" and "cash_transfers"."carrier_id" <> "cash_transfers"."sender_id"
        and "cash_transfers"."accepted_by" <> "cash_transfers"."receiver_id" and "cash_transfers"."approved_by" <> "cash_transfers"."sender_id"),
	CONSTRAINT "cash_transfers_sent" CHECK (("cash_transfers"."sent" is null) = ("cash_transfers"."sent_at" is null)),
	CONSTRAINT "cash_transfers_received" CHECK (("cash_transfers"."status" = 'received') = ("cash_transfers"."received" is not null and "cash_transfers"."received_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "cases_subject";--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "branch_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_counts" ALTER COLUMN "closing_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "transfer_id" integer;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "box_check_id" integer;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD COLUMN "transfer_id" integer;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD COLUMN "box_check_id" integer;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD COLUMN "side" text;--> statement-breakpoint
ALTER TABLE "box_checks" ADD CONSTRAINT "box_checks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_checks" ADD CONSTRAINT "box_checks_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_flags" ADD CONSTRAINT "box_flags_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_flags" ADD CONSTRAINT "box_flags_flagged_by_users_id_fk" FOREIGN KEY ("flagged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_flags" ADD CONSTRAINT "box_flags_explained_by_users_id_fk" FOREIGN KEY ("explained_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_flags" ADD CONSTRAINT "box_flags_cleared_by_users_id_fk" FOREIGN KEY ("cleared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_closings" ADD CONSTRAINT "branch_closings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_closings" ADD CONSTRAINT "branch_closings_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfer_witnesses" ADD CONSTRAINT "cash_transfer_witnesses_transfer_id_cash_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."cash_transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfer_witnesses" ADD CONSTRAINT "cash_transfer_witnesses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_carrier_id_users_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_receiver_id_users_id_fk" FOREIGN KEY ("receiver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transfers" ADD CONSTRAINT "cash_transfers_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "box_checks_branch_idx" ON "box_checks" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "box_checks_owner_idx" ON "box_checks" USING btree ("owner_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "box_checks_one_open" ON "box_checks" USING btree ("owner_id") WHERE "box_checks"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "box_flags_branch_idx" ON "box_flags" USING btree ("branch_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "box_flags_one_open" ON "box_flags" USING btree ("entry_id") WHERE "box_flags"."cleared_at" is null;--> statement-breakpoint
CREATE INDEX "expenses_branch_idx" ON "expenses" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "expenses_open_idx" ON "expenses" USING btree ("branch_id") WHERE "expenses"."status" in ('requested', 'approved');--> statement-breakpoint
CREATE INDEX "cash_transfer_witnesses_user_idx" ON "cash_transfer_witnesses" USING btree ("user_id") WHERE "cash_transfer_witnesses"."confirmed_at" is null;--> statement-breakpoint
CREATE INDEX "cash_transfers_branch_idx" ON "cash_transfers" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "cash_transfers_open_idx" ON "cash_transfers" USING btree ("status","id") WHERE "cash_transfers"."status" in ('approved', 'counted', 'sent');--> statement-breakpoint
CREATE UNIQUE INDEX "cash_transfers_one_remit" ON "cash_transfers" USING btree ("branch_id") WHERE "cash_transfers"."kind" = 'remit' and "cash_transfers"."status" in ('approved', 'counted');--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_transfer_id_cash_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."cash_transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_box_check_id_box_checks_id_fk" FOREIGN KEY ("box_check_id") REFERENCES "public"."box_checks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_transfer_id_cash_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."cash_transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_box_check_id_box_checks_id_fk" FOREIGN KEY ("box_check_id") REFERENCES "public"."box_checks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cases_one_absence" ON "cases" USING btree ("held_by_id") WHERE "cases"."kind" = 'courier_absent' and "cases"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "cases_closing_idx" ON "cases" USING btree ("closing_id") WHERE "cases"."closing_id" is not null;--> statement-breakpoint
CREATE INDEX "cases_transfer_idx" ON "cases" USING btree ("transfer_id") WHERE "cases"."transfer_id" is not null;--> statement-breakpoint
CREATE INDEX "cases_box_check_idx" ON "cases" USING btree ("box_check_id") WHERE "cases"."box_check_id" is not null;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_transfer_position" UNIQUE("transfer_id","side","position");--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_box_position" UNIQUE("box_check_id","position");--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_subject" CHECK (("cases"."kind" = 'missing') = ("cases"."shipment_id" is not null)
        and num_nonnulls("cases"."closing_id", "cases"."transfer_id", "cases"."box_check_id")
          = (case when "cases"."kind" in ('cash_shortage', 'cash_surplus') then 1 else 0 end));--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_subject" CHECK (num_nonnulls("cash_counts"."closing_id", "cash_counts"."transfer_id", "cash_counts"."box_check_id") = 1
        and ("cash_counts"."transfer_id" is null) = ("cash_counts"."side" is null));--> statement-breakpoint

-- ─── نقد الفرع: يراه من يعمل بالنقد ومن يعتمده. والخدمة تفحص الدور في كل خطوة، ثم يكتب النظام مع القيد ───
alter table cash_transfers enable row level security;
--> statement-breakpoint
create policy cash_transfers_read on cash_transfers for select using (
  (select app_scope()) = 'system'
  or (app_in_branch(branch_id) and (select app_may(array['cash.receive', 'cash.approve',
    'couriers.witness', 'money.read'])))
);
--> statement-breakpoint
create policy cash_transfers_write on cash_transfers for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table cash_transfer_witnesses enable row level security;
--> statement-breakpoint
create policy cash_transfer_witnesses_read on cash_transfer_witnesses for select
  using (exists (select 1 from cash_transfers t where t.id = transfer_id));
--> statement-breakpoint
create policy cash_transfer_witnesses_write on cash_transfer_witnesses for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table box_checks enable row level security;
--> statement-breakpoint
create policy box_checks_read on box_checks for select using (
  (select app_scope()) = 'system'
  or owner_id = (select app_user_id())
  or (app_in_branch(branch_id) and (select app_may(array['cash.approve', 'money.read'])))
);
--> statement-breakpoint
create policy box_checks_write on box_checks for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table branch_closings enable row level security;
--> statement-breakpoint
create policy branch_closings_read on branch_closings for select using (
  (select app_scope()) = 'system'
  or (app_in_branch(branch_id) and (select app_may(array['cash.receive', 'cash.approve', 'money.read'])))
);
--> statement-breakpoint
create policy branch_closings_write on branch_closings for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger branch_closings_no_change before update or delete on branch_closings
  for each statement execute function is_append_only();
--> statement-breakpoint
alter table expenses enable row level security;
--> statement-breakpoint
create policy expenses_read on expenses for select using (
  (select app_scope()) = 'system'
  or (app_in_branch(branch_id) and (select app_may(array['cash.receive', 'cash.approve', 'money.read'])))
);
--> statement-breakpoint
create policy expenses_write on expenses for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table box_flags enable row level security;
--> statement-breakpoint
create policy box_flags_read on box_flags for select using (
  (select app_scope()) = 'system'
  or (app_in_branch(branch_id) and (select app_may(array['cash.receive', 'cash.approve', 'money.read'])))
);
--> statement-breakpoint
create policy box_flags_write on box_flags for all using ((select app_scope()) = 'system');
--> statement-breakpoint
-- كل عدّ يُكتب باسم من عدّ، ويراه من يرى ما عُدّ من أجله
drop policy cash_counts_read on cash_counts;
--> statement-breakpoint
create policy cash_counts_read on cash_counts for select using (
  exists (select 1 from cash_closings c where c.id = closing_id)
  or exists (select 1 from cash_transfers t where t.id = transfer_id)
  or exists (select 1 from box_checks b where b.id = box_check_id)
);
--> statement-breakpoint
drop policy cash_counts_insert on cash_counts;
--> statement-breakpoint
create policy cash_counts_insert on cash_counts for insert with check (
  counted_by = (select app_user_id())
  and (select app_may(array['cash.receive', 'couriers.supervise']))
  and (exists (select 1 from cash_closings c where c.id = closing_id and c.closed_at is null)
    or exists (select 1 from cash_transfers t where t.id = transfer_id
      and t.status in ('approved', 'counted', 'sent'))
    or exists (select 1 from box_checks b where b.id = box_check_id and b.closed_at is null))
);
--> statement-breakpoint
grant select, insert, update on cash_transfers, cash_transfer_witnesses, box_checks, expenses, box_flags
  to dahab_app;
--> statement-breakpoint
grant delete on cash_transfer_witnesses to dahab_app;
--> statement-breakpoint
grant select, insert on branch_closings to dahab_app;
