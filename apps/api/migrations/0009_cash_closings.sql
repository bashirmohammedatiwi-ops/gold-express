CREATE TABLE "cash_closings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cash_closings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"courier_id" uuid NOT NULL,
	"courier_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"cashier_id" uuid NOT NULL,
	"cashier_name" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owed" bigint NOT NULL,
	"shipments" integer NOT NULL,
	"commission" bigint NOT NULL,
	"counted" bigint,
	"answer" text,
	"answered_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"witness_id" uuid,
	"witness_name" text,
	"note" text,
	CONSTRAINT "cash_closings_closed" CHECK (("cash_closings"."closed_at" is null) = ("cash_closings"."counted" is null)),
	CONSTRAINT "cash_closings_other_people" CHECK ("cash_closings"."cashier_id" <> "cash_closings"."courier_id" and "cash_closings"."witness_id" <> "cash_closings"."cashier_id"
        and "cash_closings"."witness_id" <> "cash_closings"."courier_id")
);
--> statement-breakpoint
CREATE TABLE "cash_counts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cash_counts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"closing_id" integer NOT NULL,
	"position" smallint NOT NULL,
	"notes" jsonb NOT NULL,
	"total" bigint NOT NULL,
	"counted_by" uuid NOT NULL,
	"counted_by_name" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_counts_position" UNIQUE("closing_id","position")
);
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "shipment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "closing_id" integer;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "decision_note" text;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "return_approved_by" uuid;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "closing_id" integer;--> statement-breakpoint
ALTER TABLE "cash_closings" ADD CONSTRAINT "cash_closings_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_closings" ADD CONSTRAINT "cash_closings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_closings" ADD CONSTRAINT "cash_closings_cashier_id_users_id_fk" FOREIGN KEY ("cashier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_closings" ADD CONSTRAINT "cash_closings_witness_id_users_id_fk" FOREIGN KEY ("witness_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_closing_id_cash_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."cash_closings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_counted_by_users_id_fk" FOREIGN KEY ("counted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_closings_branch_idx" ON "cash_closings" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "cash_closings_courier_idx" ON "cash_closings" USING btree ("courier_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_closings_one_open" ON "cash_closings" USING btree ("courier_id") WHERE "cash_closings"."closed_at" is null;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_closing_id_cash_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."cash_closings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_return_approved_by_users_id_fk" FOREIGN KEY ("return_approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_closing_id_cash_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."cash_closings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_dues_closing_idx" ON "merchant_dues" USING btree ("closing_id");--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_subject" CHECK (("cases"."kind" = 'missing') = ("cases"."shipment_id" is not null)
        and ("cases"."kind" = 'missing') = ("cases"."closing_id" is null));--> statement-breakpoint

-- ─── إقفال النقد: يراه الفرع والمندوب نفسه، ويكتبه من يعدّ. المال نفسه يكتبه النظام ───
alter table cash_closings enable row level security;
--> statement-breakpoint
create policy cash_closings_read on cash_closings for select using (
  (select app_scope()) = 'system'
  or courier_id = (select app_user_id())
  or (app_in_branch(branch_id)
    and (select app_may(array['cash.receive', 'couriers.supervise', 'money.read'])))
);
--> statement-breakpoint
create policy cash_closings_write on cash_closings for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table cash_counts enable row level security;
--> statement-breakpoint
create policy cash_counts_read on cash_counts for select
  using (exists (select 1 from cash_closings c where c.id = closing_id));
--> statement-breakpoint
create policy cash_counts_insert on cash_counts for insert with check (
  counted_by = (select app_user_id())
  and (select app_may(array['cash.receive', 'couriers.supervise']))
  and exists (select 1 from cash_closings c where c.id = closing_id and c.closed_at is null)
);
--> statement-breakpoint
create trigger cash_counts_no_change before update or delete on cash_counts
  for each statement execute function is_append_only();
--> statement-breakpoint
grant select, insert, update on cash_closings to dahab_app;
--> statement-breakpoint
grant select, insert on cash_counts to dahab_app;
--> statement-breakpoint
-- القرار تفحصه الخدمة، ثم يكتبه النظام مع قيده
create policy cases_decide on cases for update using ((select app_scope()) = 'system');
