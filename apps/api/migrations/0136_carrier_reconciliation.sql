CREATE TABLE "carrier_reconciliation_rows" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_reconciliation_rows_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reconciliation_id" integer NOT NULL,
	"carrier_id" integer NOT NULL,
	"line" integer,
	"parcel_id" integer,
	"is_ours" boolean NOT NULL,
	"number" text NOT NULL,
	"their_number" text,
	"said_state" text,
	"said_cash" bigint,
	"said_fee" bigint,
	"said_day" date,
	"our_state" text,
	"our_cash" bigint,
	"our_fee" bigint,
	"our_day" date,
	"outcome" text NOT NULL,
	"differs" text[] NOT NULL,
	"reasons" text[] NOT NULL,
	"step" text DEFAULT 'open' NOT NULL,
	"note" text,
	"note_by_name" text,
	"note_at" timestamp with time zone,
	"answer" text,
	"answer_by_name" text,
	"answer_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "carrier_reconciliations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "carrier_reconciliations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"carrier_id" integer NOT NULL,
	"from_day" date NOT NULL,
	"to_day" date NOT NULL,
	"covers" text NOT NULL,
	"source" text NOT NULL,
	"file_name" text,
	"by_id" uuid,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"compared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"matched" integer DEFAULT 0 NOT NULL,
	"different" integer DEFAULT 0 NOT NULL,
	"missing_here" integer DEFAULT 0 NOT NULL,
	"missing_there" integer DEFAULT 0 NOT NULL,
	"our_cash" bigint DEFAULT 0 NOT NULL,
	"our_fee" bigint DEFAULT 0 NOT NULL,
	"their_cash" bigint DEFAULT 0 NOT NULL,
	"their_fee" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "carrier_reconciliations_request" UNIQUE("carrier_id","request_id"),
	CONSTRAINT "carrier_reconciliations_days" CHECK ("carrier_reconciliations"."from_day" <= "carrier_reconciliations"."to_day")
);
--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "statement_headers" jsonb;--> statement-breakpoint
ALTER TABLE "carrier_reconciliation_rows" ADD CONSTRAINT "carrier_reconciliation_rows_reconciliation_id_carrier_reconciliations_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."carrier_reconciliations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_reconciliation_rows" ADD CONSTRAINT "carrier_reconciliation_rows_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_reconciliation_rows" ADD CONSTRAINT "carrier_reconciliation_rows_parcel_id_carrier_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."carrier_parcels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_reconciliations" ADD CONSTRAINT "carrier_reconciliations_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_reconciliations" ADD CONSTRAINT "carrier_reconciliations_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_reconciliation_rows_idx" ON "carrier_reconciliation_rows" USING btree ("reconciliation_id","outcome","id");--> statement-breakpoint
CREATE INDEX "carrier_reconciliation_rows_waiting_idx" ON "carrier_reconciliation_rows" USING btree ("reconciliation_id","id") WHERE "carrier_reconciliation_rows"."outcome" <> 'matched' and "carrier_reconciliation_rows"."step" not in ('ours', 'theirs');--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_reconciliation_rows_ours" ON "carrier_reconciliation_rows" USING btree ("reconciliation_id","parcel_id") WHERE "carrier_reconciliation_rows"."line" is null;--> statement-breakpoint
CREATE INDEX "carrier_reconciliation_rows_parcel_idx" ON "carrier_reconciliation_rows" USING btree ("parcel_id");--> statement-breakpoint
CREATE INDEX "carrier_reconciliations_carrier_idx" ON "carrier_reconciliations" USING btree ("carrier_id","id");--> statement-breakpoint

-- ------------------------------------------------------------------ بيدنا، لا من drizzle
-- المطابقة حساب، فهي لمن يرى حساب الشركات من الإدارة. والكتابة للخدمة بعد فحوصها
alter table carrier_reconciliations enable row level security;
create policy carrier_reconciliations_system on carrier_reconciliations for all
  using ((select app_scope()) = 'system');
create policy carrier_reconciliations_read on carrier_reconciliations for select
  using ((select app_can_for_company('money.read')) or (select app_can_for_company('partners.write')));
grant select, insert, update on carrier_reconciliations to dahab_app;
alter table carrier_reconciliation_rows enable row level security;
create policy carrier_reconciliation_rows_system on carrier_reconciliation_rows for all
  using ((select app_scope()) = 'system');
create policy carrier_reconciliation_rows_read on carrier_reconciliation_rows for select
  using ((select app_can_for_company('money.read')) or (select app_can_for_company('partners.write')));
grant select, insert, update on carrier_reconciliation_rows to dahab_app;
