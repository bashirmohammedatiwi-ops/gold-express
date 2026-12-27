CREATE TABLE "carrier_batches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_batches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"carrier_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opened_by" uuid NOT NULL,
	"opened_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"given_at" timestamp with time zone,
	"receiver_name" text,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "carrier_checks" (
	"carrier_id" integer NOT NULL,
	"day" date NOT NULL,
	"matched" integer NOT NULL,
	"differences" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carrier_checks_carrier_id_day_pk" PRIMARY KEY("carrier_id","day")
);
--> statement-breakpoint
CREATE TABLE "carrier_lines" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_lines_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"carrier_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"kind" text NOT NULL,
	"cash" bigint DEFAULT 0 NOT NULL,
	"fee" bigint DEFAULT 0 NOT NULL,
	"amount" bigint NOT NULL,
	"said_cash" bigint,
	"is_disputed" boolean DEFAULT false NOT NULL,
	"decided_by_name" text,
	"settlement_id" integer,
	"void_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "carrier_parcels" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_parcels_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"batch_id" integer NOT NULL,
	"carrier_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'listed' NOT NULL,
	"number" text,
	"fee" bigint NOT NULL,
	"return_fee" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone,
	"send_error" text,
	"confirmed_at" timestamp with time zone,
	"confirmed_by_name" text,
	"last_code" text,
	"heard_at" timestamp with time zone,
	"asked_at" timestamp with time zone,
	"said_returned_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "carrier_parcels_number_clean" CHECK ("carrier_parcels"."number" !~ '[[:space:]٠-٩۰-۹a-z]')
);
--> statement-breakpoint
CREATE TABLE "carrier_prices" (
	"carrier_id" integer NOT NULL,
	"governorate" text NOT NULL,
	"center_fee" bigint NOT NULL,
	"edge_fee" bigint NOT NULL,
	"return_fee" bigint NOT NULL,
	"is_routed" boolean NOT NULL,
	CONSTRAINT "carrier_prices_carrier_id_governorate_pk" PRIMARY KEY("carrier_id","governorate"),
	CONSTRAINT "carrier_prices_not_negative" CHECK (least("carrier_prices"."center_fee", "carrier_prices"."edge_fee", "carrier_prices"."return_fee") >= 0)
);
--> statement-breakpoint
CREATE TABLE "carrier_settlements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_settlements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"carrier_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"they_owe" bigint NOT NULL,
	"we_owe" bigint NOT NULL,
	"way" text,
	"reference" text,
	"payout_id" integer,
	"by_id" uuid NOT NULL,
	"by_name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "carrier_statuses" (
	"carrier_id" integer NOT NULL,
	"code" text NOT NULL,
	"meaning" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carrier_statuses_carrier_id_code_pk" PRIMARY KEY("carrier_id","code"),
	CONSTRAINT "carrier_statuses_reason" CHECK (("carrier_statuses"."meaning" is not distinct from 'failed') = ("carrier_statuses"."reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "carrier_updates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_updates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"carrier_id" integer NOT NULL,
	"external_id" text NOT NULL,
	"parcel_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	"code" text NOT NULL,
	"said_at" timestamp with time zone NOT NULL,
	"amount" bigint,
	"postponed_to" date,
	"note" text,
	"status" text NOT NULL,
	"problem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_by" uuid,
	"seen_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "carriers" (
	"merchant_id" integer PRIMARY KEY NOT NULL,
	"link" text NOT NULL,
	"system" text,
	"base_url" text,
	"secret" text,
	"debt_ceiling" bigint,
	"started_at" timestamp with time zone,
	"stopped_at" timestamp with time zone,
	"news_cursor" text,
	"heard_at" timestamp with time zone,
	"link_error" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "merchant_dues" DROP CONSTRAINT "merchant_dues_source";--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "carrier_id" integer;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "settlement_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "carrier_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "carrier_name" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "carrier_number" text;--> statement-breakpoint
ALTER TABLE "carrier_batches" ADD CONSTRAINT "carrier_batches_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_batches" ADD CONSTRAINT "carrier_batches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_batches" ADD CONSTRAINT "carrier_batches_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_checks" ADD CONSTRAINT "carrier_checks_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_lines" ADD CONSTRAINT "carrier_lines_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_lines" ADD CONSTRAINT "carrier_lines_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_lines" ADD CONSTRAINT "carrier_lines_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_lines" ADD CONSTRAINT "carrier_lines_settlement_id_carrier_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."carrier_settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_parcels" ADD CONSTRAINT "carrier_parcels_batch_id_carrier_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."carrier_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_parcels" ADD CONSTRAINT "carrier_parcels_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_parcels" ADD CONSTRAINT "carrier_parcels_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_parcels" ADD CONSTRAINT "carrier_parcels_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_prices" ADD CONSTRAINT "carrier_prices_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_settlements" ADD CONSTRAINT "carrier_settlements_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_settlements" ADD CONSTRAINT "carrier_settlements_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_settlements" ADD CONSTRAINT "carrier_settlements_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_statuses" ADD CONSTRAINT "carrier_statuses_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_updates" ADD CONSTRAINT "carrier_updates_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_updates" ADD CONSTRAINT "carrier_updates_parcel_id_carrier_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."carrier_parcels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_updates" ADD CONSTRAINT "carrier_updates_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_updates" ADD CONSTRAINT "carrier_updates_seen_by_users_id_fk" FOREIGN KEY ("seen_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_batches_one_open" ON "carrier_batches" USING btree ("carrier_id","branch_id") WHERE "carrier_batches"."status" = 'open';--> statement-breakpoint
CREATE INDEX "carrier_batches_branch_idx" ON "carrier_batches" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "carrier_batches_carrier_idx" ON "carrier_batches" USING btree ("carrier_id","id");--> statement-breakpoint
CREATE INDEX "carrier_lines_open_idx" ON "carrier_lines" USING btree ("carrier_id","id") WHERE "carrier_lines"."settlement_id" is null and "carrier_lines"."void_at" is null;--> statement-breakpoint
CREATE INDEX "carrier_lines_shipment_idx" ON "carrier_lines" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "carrier_lines_settlement_idx" ON "carrier_lines" USING btree ("settlement_id");--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_parcels_once" ON "carrier_parcels" USING btree ("shipment_id") WHERE "carrier_parcels"."status" <> 'removed';--> statement-breakpoint
CREATE INDEX "carrier_parcels_number_idx" ON "carrier_parcels" USING btree ("carrier_id","number");--> statement-breakpoint
CREATE INDEX "carrier_parcels_batch_idx" ON "carrier_parcels" USING btree ("batch_id","id");--> statement-breakpoint
CREATE INDEX "carrier_parcels_open_idx" ON "carrier_parcels" USING btree ("carrier_id","branch_id","id") WHERE "carrier_parcels"."status" in ('listed', 'given', 'held');--> statement-breakpoint
CREATE INDEX "carrier_parcels_sending_idx" ON "carrier_parcels" USING btree ("next_try_at") WHERE "carrier_parcels"."next_try_at" is not null;--> statement-breakpoint
CREATE INDEX "carrier_parcels_silent_idx" ON "carrier_parcels" USING btree ("heard_at") WHERE "carrier_parcels"."status" = 'held';--> statement-breakpoint
CREATE INDEX "carrier_parcels_ended_idx" ON "carrier_parcels" USING btree ("carrier_id","ended_at") WHERE "carrier_parcels"."status" = 'ended';--> statement-breakpoint
CREATE INDEX "carrier_settlements_carrier_idx" ON "carrier_settlements" USING btree ("carrier_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_updates_once" ON "carrier_updates" USING btree ("carrier_id","external_id");--> statement-breakpoint
CREATE INDEX "carrier_updates_parcel_idx" ON "carrier_updates" USING btree ("parcel_id","id");--> statement-breakpoint
CREATE INDEX "carrier_updates_waiting_idx" ON "carrier_updates" USING btree ("carrier_id","code","id") WHERE "carrier_updates"."status" in ('unknown', 'refused') and "carrier_updates"."seen_at" is null;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_carrier_id_merchants_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_settlement_id_carrier_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."carrier_settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_id_merchants_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipments_carrier_number_idx" ON "shipments" USING btree ("carrier_number") WHERE "shipments"."carrier_number" is not null;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_source" CHECK (("merchant_dues"."kind" in ('opening', 'carrier_settled'))
          = (num_nonnulls("merchant_dues"."old_number", "merchant_dues"."reason") = 1)
        and ("merchant_dues"."shipment_id" is not null or "merchant_dues"."kind" in ('opening', 'carrier_settled')));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_number_clean" CHECK ("shipments"."carrier_number" !~ '[[:space:]٠-٩۰-۹a-z]');
--> statement-breakpoint
alter table carriers enable row level security;
--> statement-breakpoint
create policy carriers_system on carriers for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carriers_read on carriers for select using ((select app_is_staff()));
--> statement-breakpoint
create policy carriers_manage on carriers for all using (
  (select app_is_staff()) and (select app_can_for_company('partners.write'))
);
--> statement-breakpoint
grant select, insert, update on carriers to dahab_app;
--> statement-breakpoint
-- الأسعار والحساب للإدارة. المخزن يسلّم الشحنة ولا يعرف أجرتها
alter table carrier_prices enable row level security;
--> statement-breakpoint
create policy carrier_prices_system on carrier_prices for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_prices_read on carrier_prices for select
  using ((select app_can_for_company('money.read')));
--> statement-breakpoint
create policy carrier_prices_manage on carrier_prices for all
  using ((select app_can_for_company('partners.write')));
--> statement-breakpoint
grant select, insert, update, delete on carrier_prices to dahab_app;
--> statement-breakpoint
alter table carrier_statuses enable row level security;
--> statement-breakpoint
create policy carrier_statuses_system on carrier_statuses for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_statuses_read on carrier_statuses for select using ((select app_is_staff()));
--> statement-breakpoint
create policy carrier_statuses_manage on carrier_statuses for all using (
  (select app_is_staff()) and (select app_can_for_company('partners.write'))
);
--> statement-breakpoint
grant select, insert, update on carrier_statuses to dahab_app;
--> statement-breakpoint
-- ما يعمل عليه فرع يراه فرعه. والكتابة للخدمة بعد فحوصها
alter table carrier_batches enable row level security;
--> statement-breakpoint
create policy carrier_batches_system on carrier_batches for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_batches_read on carrier_batches for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
grant select, insert, update on carrier_batches to dahab_app;
--> statement-breakpoint
alter table carrier_parcels enable row level security;
--> statement-breakpoint
create policy carrier_parcels_system on carrier_parcels for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_parcels_read on carrier_parcels for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
grant select, insert, update on carrier_parcels to dahab_app;
--> statement-breakpoint
alter table carrier_updates enable row level security;
--> statement-breakpoint
create policy carrier_updates_system on carrier_updates for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_updates_read on carrier_updates for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
grant select, insert, update on carrier_updates to dahab_app;
--> statement-breakpoint
alter table carrier_settlements enable row level security;
--> statement-breakpoint
create policy carrier_settlements_system on carrier_settlements for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_settlements_read on carrier_settlements for select
  using ((select app_can_for_company('money.read')) or (select app_can_for_company('partners.write')));
--> statement-breakpoint
grant select, insert, update on carrier_settlements to dahab_app;
--> statement-breakpoint
alter table carrier_lines enable row level security;
--> statement-breakpoint
create policy carrier_lines_system on carrier_lines for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_lines_read on carrier_lines for select
  using ((select app_can_for_company('money.read')) or (select app_can_for_company('partners.write')));
--> statement-breakpoint
grant select, insert, update on carrier_lines to dahab_app;
--> statement-breakpoint
alter table carrier_checks enable row level security;
--> statement-breakpoint
create policy carrier_checks_system on carrier_checks for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_checks_read on carrier_checks for select using ((select app_is_staff()));
--> statement-breakpoint
grant select, insert, update on carrier_checks to dahab_app;
--> statement-breakpoint
-- منطقة بلا فرع يعمل نوصل إليها إذا كانت شركة تعمل تأخذ شحنات محافظتها. من يسأل قد لا يرى الشركات
create function is_area_served(to_branch integer, in_governorate text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from branches where id = to_branch and is_open)
    or exists (
      select 1 from carrier_prices p join carriers c on c.merchant_id = p.carrier_id
      where p.governorate = in_governorate and p.is_routed
        and c.started_at is not null and c.stopped_at is null
        and exists (select 1 from module_switches s
          where s.module = 'carriers' and s.branch_id is null and s.enabled)
    )
$$;
--> statement-breakpoint
grant execute on function is_area_served(integer, text) to dahab_app;
--> statement-breakpoint
-- لا فرع يعمل هناك، فتخرج من هنا مع الشركة ولا تنتظر رحلة
create function goes_by_carrier(to_branch integer, in_governorate text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from branches where id = to_branch and is_open)
    and is_area_served(to_branch, in_governorate)
$$;
--> statement-breakpoint
grant execute on function goes_by_carrier(integer, text) to dahab_app;
