CREATE TABLE "amount_requests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "amount_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"shipment_id" bigint NOT NULL,
	"before" bigint NOT NULL,
	"after" bigint NOT NULL,
	"reason" text,
	"note" text,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"asked_by" uuid,
	"asked_by_member" integer,
	"asked_by_name" text NOT NULL,
	"owner_from" timestamp with time zone NOT NULL,
	"owner_only" boolean NOT NULL,
	"due_at" timestamp with time zone,
	"way" text,
	"answered_at" timestamp with time zone,
	"answered_by_member" integer,
	"answered_by_name" text,
	"confirmed_by" uuid,
	CONSTRAINT "amount_requests_request" UNIQUE("request_id"),
	CONSTRAINT "amount_requests_amounts" CHECK ("amount_requests"."after" >= 0 and "amount_requests"."before" <> "amount_requests"."after"),
	CONSTRAINT "amount_requests_one_asker" CHECK (num_nonnulls("amount_requests"."asked_by", "amount_requests"."asked_by_member") = 1),
	CONSTRAINT "amount_requests_approval" CHECK (("amount_requests"."status" = 'approved') = ("amount_requests"."way" is not null) and ("amount_requests"."way" is null or "amount_requests"."answered_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "merchant_rules" (
	"merchant_id" integer PRIMARY KEY NOT NULL,
	"min_percent" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_rules_percent" CHECK ("merchant_rules"."min_percent" between 50 and 99)
);
--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "allow_partial" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_asked_by_member_merchant_members_id_fk" FOREIGN KEY ("asked_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_answered_by_member_merchant_members_id_fk" FOREIGN KEY ("answered_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_rules" ADD CONSTRAINT "merchant_rules_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "amount_requests_shipment_idx" ON "amount_requests" USING btree ("shipment_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "amount_requests_waiting" ON "amount_requests" USING btree ("shipment_id") WHERE "amount_requests"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "amount_requests_due_idx" ON "amount_requests" USING btree ("due_at") WHERE "amount_requests"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "amount_requests_member_idx" ON "amount_requests" USING btree ("answered_by_member","answered_at") WHERE "amount_requests"."status" = 'approved';--> statement-breakpoint

-- ─── طلب المبلغ يراه من يرى شحنته. ونسبة التاجر للنظام وحده، والخدمة تعطيها لصاحب الحساب ───
alter table amount_requests enable row level security;
--> statement-breakpoint
create policy amount_requests_read on amount_requests for select using (
  (select app_scope()) = 'system' or exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy amount_requests_add on amount_requests for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy amount_requests_change on amount_requests for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table merchant_rules enable row level security;
--> statement-breakpoint
create policy merchant_rules_system on merchant_rules for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on amount_requests, merchant_rules to dahab_app;
