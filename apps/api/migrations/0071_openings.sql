CREATE TABLE "moved_shipments" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"opening_id" integer,
	"return_fee_charged" boolean DEFAULT false NOT NULL,
	"maybe_paid" text
);
--> statement-breakpoint
CREATE TABLE "opening_calls" (
	"opening_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"result" text NOT NULL,
	"note" text,
	"called_by" uuid NOT NULL,
	"called_by_name" text NOT NULL,
	"called_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_calls_opening_id_merchant_id_pk" PRIMARY KEY("opening_id","merchant_id")
);
--> statement-breakpoint
CREATE TABLE "opening_counts" (
	"opening_id" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"user_name" text NOT NULL,
	"is_courier" boolean NOT NULL,
	"counted" bigint,
	"witness_id" uuid,
	"witness_name" text,
	"witnessed_at" timestamp with time zone,
	"booked" bigint,
	"commission" bigint DEFAULT 0 NOT NULL,
	"booked_by" uuid,
	CONSTRAINT "opening_counts_opening_id_user_id_pk" PRIMARY KEY("opening_id","user_id"),
	CONSTRAINT "opening_counts_positive" CHECK ("opening_counts"."counted" >= 0 and "opening_counts"."booked" >= 0 and "opening_counts"."commission" >= 0),
	CONSTRAINT "opening_counts_witness" CHECK ("opening_counts"."witness_id" is null or "opening_counts"."witness_id" <> "opening_counts"."user_id")
);
--> statement-breakpoint
CREATE TABLE "opening_debts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opening_debts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"opening_id" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"user_name" text NOT NULL,
	"amount" bigint NOT NULL,
	"instalment" bigint NOT NULL,
	"reason" text NOT NULL,
	"paper" text NOT NULL,
	"added_by" uuid NOT NULL,
	CONSTRAINT "opening_debts_amount" CHECK ("opening_debts"."amount" > 0 and "opening_debts"."instalment" between 1 and "opening_debts"."amount")
);
--> statement-breakpoint
CREATE TABLE "opening_files" (
	"opening_id" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"uploaded_by_name" text NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_files_opening_id_kind_pk" PRIMARY KEY("opening_id","kind")
);
--> statement-breakpoint
CREATE TABLE "opening_rows" (
	"opening_id" integer NOT NULL,
	"kind" text NOT NULL,
	"line" integer NOT NULL,
	"cells" jsonb NOT NULL,
	"fields" jsonb,
	"problem" text,
	"old_number" text,
	"number" text,
	"price" bigint,
	CONSTRAINT "opening_rows_opening_id_kind_line_pk" PRIMARY KEY("opening_id","kind","line")
);
--> statement-breakpoint
CREATE TABLE "opening_scans" (
	"opening_id" integer NOT NULL,
	"code" text NOT NULL,
	"result" text NOT NULL,
	"branch_id" integer NOT NULL,
	"courier_id" uuid,
	"courier_name" text,
	"scanned_by" uuid NOT NULL,
	"scanned_by_name" text NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_scans_opening_id_code_pk" PRIMARY KEY("opening_id","code")
);
--> statement-breakpoint
CREATE TABLE "openings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "openings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sample_seed" uuid DEFAULT gen_random_uuid() NOT NULL,
	"started_by" uuid NOT NULL,
	"signed_by" uuid,
	"signed_by_name" text,
	"signed_at" timestamp with time zone,
	"office_merchants" bigint,
	"office_held" bigint,
	"has_own_records" boolean DEFAULT true NOT NULL,
	"figures_by" uuid,
	"figures_by_name" text,
	"gap_reasons" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"missing_decision" text,
	"missing_decided_by" uuid,
	"approved_by" uuid,
	"approved_by_name" text,
	"approved_at" timestamp with time zone,
	"balance" bigint,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"files_deleted_at" timestamp with time zone,
	CONSTRAINT "openings_steps" CHECK (("openings"."status" <> 'signed' or "openings"."signed_at" is not null)
        and ("openings"."status" not in ('draft', 'signed') or "openings"."approved_at" is null)
        and ("openings"."approved_at" is null) = ("openings"."balance" is null)
        and ("openings"."status" = 'cancelled') = ("openings"."cancelled_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "cases_subject";--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "opening_id" integer;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "old_number" text;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "is_handover_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "moved_shipments" ADD CONSTRAINT "moved_shipments_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moved_shipments" ADD CONSTRAINT "moved_shipments_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_calls" ADD CONSTRAINT "opening_calls_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_calls" ADD CONSTRAINT "opening_calls_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_calls" ADD CONSTRAINT "opening_calls_called_by_users_id_fk" FOREIGN KEY ("called_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_counts" ADD CONSTRAINT "opening_counts_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_counts" ADD CONSTRAINT "opening_counts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_counts" ADD CONSTRAINT "opening_counts_witness_id_users_id_fk" FOREIGN KEY ("witness_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_counts" ADD CONSTRAINT "opening_counts_booked_by_users_id_fk" FOREIGN KEY ("booked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_debts" ADD CONSTRAINT "opening_debts_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_debts" ADD CONSTRAINT "opening_debts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_debts" ADD CONSTRAINT "opening_debts_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_files" ADD CONSTRAINT "opening_files_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_files" ADD CONSTRAINT "opening_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_rows" ADD CONSTRAINT "opening_rows_file" FOREIGN KEY ("opening_id","kind") REFERENCES "public"."opening_files"("opening_id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_scans" ADD CONSTRAINT "opening_scans_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_scans" ADD CONSTRAINT "opening_scans_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_scans" ADD CONSTRAINT "opening_scans_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_scans" ADD CONSTRAINT "opening_scans_scanned_by_users_id_fk" FOREIGN KEY ("scanned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_signed_by_users_id_fk" FOREIGN KEY ("signed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_figures_by_users_id_fk" FOREIGN KEY ("figures_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_missing_decided_by_users_id_fk" FOREIGN KEY ("missing_decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moved_shipments_opening_idx" ON "moved_shipments" USING btree ("opening_id");--> statement-breakpoint
CREATE INDEX "opening_debts_opening_idx" ON "opening_debts" USING btree ("opening_id");--> statement-breakpoint
CREATE INDEX "opening_rows_old_number" ON "opening_rows" USING btree ("old_number") WHERE "opening_rows"."old_number" is not null;--> statement-breakpoint
CREATE INDEX "opening_scans_branch_idx" ON "opening_scans" USING btree ("branch_id","scanned_at");--> statement-breakpoint
CREATE UNIQUE INDEX "openings_one_live" ON "openings" USING btree ("branch_id") WHERE "openings"."status" <> 'cancelled';--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cases_opening_idx" ON "cases" USING btree ("opening_id") WHERE "cases"."opening_id" is not null;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_old_number_unique" UNIQUE("old_number");--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_subject" CHECK (num_nonnulls("cases"."closing_id", "cases"."transfer_id", "cases"."box_check_id",
          case when "cases"."kind" in ('cash_shortage', 'cash_surplus') then "cases"."opening_id" end)
          = (case when "cases"."kind" = 'cash_shortage'
            or ("cases"."kind" = 'cash_surplus' and "cases"."shipment_id" is null) then 1 else 0 end)
        and ("cases"."kind" <> 'missing' or "cases"."shipment_id" is not null)
        and ("cases"."kind" <> 'cash_shortage' or "cases"."shipment_id" is null));--> statement-breakpoint

-- ─── الدفعة يراها فرعها والإدارة. وكل كتابة فيها بصلاحية النظام بعد فحص صاحبها ───
alter table openings enable row level security;
--> statement-breakpoint
create policy openings_read on openings for select using (
  (select app_scope()) = 'system' or (select app_sees_all())
  or ((select app_is_staff()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy openings_write on openings for all using ((select app_scope()) = 'system');
--> statement-breakpoint
do $$
declare t text;
begin
  foreach t in array array['opening_files', 'opening_counts', 'opening_debts',
    'opening_calls', 'opening_scans'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (
      exists (select 1 from openings o where o.id = opening_id))', t || '_read', t);
    execute format('create policy %I on %I for all using ((select app_scope()) = ''system'')',
      t || '_write', t);
  end loop;
end $$;
--> statement-breakpoint
-- فيها هواتف الزبائن وأرصدة التجار، فلا يفتحها إلا من رفعها والإدارة العامة
alter table opening_rows enable row level security;
--> statement-breakpoint
create policy opening_rows_read on opening_rows for select using (
  (select app_scope()) = 'system' or (select app_sees_all())
  or exists (select 1 from opening_files f where f.opening_id = opening_rows.opening_id
    and f.kind = opening_rows.kind and f.uploaded_by = (select app_user_id()))
);
--> statement-breakpoint
create policy opening_rows_write on opening_rows for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table moved_shipments enable row level security;
--> statement-breakpoint
create policy moved_shipments_system on moved_shipments for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on openings, opening_files, opening_rows, opening_counts,
  opening_debts, opening_calls, opening_scans, moved_shipments to dahab_app;
