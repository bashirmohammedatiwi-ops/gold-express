CREATE TABLE "payouts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payouts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"merchant_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text NOT NULL,
	"method" text NOT NULL,
	"amount" bigint NOT NULL,
	"line_count" integer NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"reviewed_by" uuid,
	"reviewed_by_name" text,
	"first_approved_by" uuid,
	"first_approved_by_name" text,
	"approved_by" uuid,
	"approved_by_name" text,
	"approved_at" timestamp with time zone,
	"paid_by" uuid,
	"paid_by_name" text,
	"carrier_id" uuid,
	"carrier_name" text,
	"out_at" timestamp with time zone,
	"receiver_name" text,
	"paid_at" timestamp with time zone,
	"refusal" text,
	"note" text,
	"ended_at" timestamp with time zone,
	CONSTRAINT "payouts_positive" CHECK ("payouts"."amount" > 0 or "payouts"."status" in ('cancelled', 'rejected')),
	CONSTRAINT "payouts_other_people" CHECK ("payouts"."approved_by" <> "payouts"."prepared_by" and "payouts"."approved_by" <> "payouts"."reviewed_by"
        and "payouts"."approved_by" <> "payouts"."first_approved_by" and "payouts"."first_approved_by" <> "payouts"."prepared_by"
        and "payouts"."first_approved_by" <> "payouts"."reviewed_by")
);
--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "payout_id" integer;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_first_approved_by_users_id_fk" FOREIGN KEY ("first_approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_carrier_id_users_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payouts_branch_idx" ON "payouts" USING btree ("branch_id","status","id");--> statement-breakpoint
CREATE INDEX "payouts_merchant_idx" ON "payouts" USING btree ("merchant_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_one_open" ON "payouts" USING btree ("merchant_id") WHERE "payouts"."status" in ('requested', 'reviewed', 'approved', 'out');--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_dues_payout_idx" ON "merchant_dues" USING btree ("payout_id");--> statement-breakpoint
CREATE INDEX "merchant_dues_unpaid_idx" ON "merchant_dues" USING btree ("merchant_id","id") WHERE "merchant_dues"."paid_at" is null and "merchant_dues"."void_at" is null;--> statement-breakpoint

-- الخدمة تفحص من يراجع ومن يوافق ومن يدفع، ثم يكتبها النظام مع قيدها
alter table payouts enable row level security;
--> statement-breakpoint
create policy payouts_read on payouts for select using (
  (select app_scope()) = 'system'
  or (app_in_branch(branch_id) and (select app_may(array['payouts.prepare', 'payouts.approve',
    'payouts.approve_large', 'money.read', 'merchants.write'])))
);
--> statement-breakpoint
create policy payouts_write on payouts for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on payouts to dahab_app;
