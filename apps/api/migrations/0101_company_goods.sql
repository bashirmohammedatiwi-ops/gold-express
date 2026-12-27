CREATE TABLE "company_goods" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "company_goods_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"shipment_id" bigint NOT NULL,
	"merchant_id" integer NOT NULL,
	"merchant_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"cost" bigint NOT NULL,
	"case_id" integer NOT NULL,
	"compensation_id" integer,
	"carrier_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"arrive_by" timestamp with time zone,
	"late_case_id" integer,
	"held_at_id" integer,
	"stored_at" timestamp with time zone,
	"kept_by" uuid,
	"kept_by_name" text,
	"free_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "company_goods_cost" CHECK ("company_goods"."cost" > 0),
	CONSTRAINT "company_goods_paid_by" CHECK (("company_goods"."kind" = 'leftover') = ("company_goods"."compensation_id" is null)),
	CONSTRAINT "company_goods_stored" CHECK ("company_goods"."status" not in ('stored', 'theirs', 'sold', 'destroyed')
        or ("company_goods"."held_at_id" is not null and "company_goods"."stored_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "goods_decisions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "goods_decisions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"goods_id" integer NOT NULL,
	"action" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"note" text NOT NULL,
	"is_intact" boolean NOT NULL,
	"is_perishable" boolean NOT NULL,
	"quotes" integer[] NOT NULL,
	"price" bigint,
	"needed_people" smallint NOT NULL,
	"proposed_by" uuid NOT NULL,
	"proposed_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"buyer_name" text,
	"buyer_phone" text,
	"sold_for" bigint,
	"done_by" uuid,
	"done_by_name" text,
	"done_at" timestamp with time zone,
	"witnessed_by" uuid,
	"witnessed_by_name" text,
	"ended_at" timestamp with time zone,
	CONSTRAINT "goods_decisions_priced" CHECK (("goods_decisions"."action" = 'sell') = ("goods_decisions"."price" is not null)),
	CONSTRAINT "goods_decisions_done" CHECK ("goods_decisions"."status" <> 'done' or ("goods_decisions"."done_by" is not null and case "goods_decisions"."action"
        when 'sell' then "goods_decisions"."sold_for" >= "goods_decisions"."price" and "goods_decisions"."buyer_phone" is not null
        else "goods_decisions"."witnessed_by" is not null and "goods_decisions"."witnessed_by" <> "goods_decisions"."done_by" end))
);
--> statement-breakpoint
CREATE TABLE "goods_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "goods_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"goods_id" integer NOT NULL,
	"decision_id" integer,
	"step" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goods_photos" (
	"photo_id" integer PRIMARY KEY NOT NULL,
	"goods_id" integer NOT NULL,
	"decision_id" integer
);
--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_compensation_id_compensations_id_fk" FOREIGN KEY ("compensation_id") REFERENCES "public"."compensations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_late_case_id_cases_id_fk" FOREIGN KEY ("late_case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_held_at_id_branches_id_fk" FOREIGN KEY ("held_at_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_goods" ADD CONSTRAINT "company_goods_kept_by_users_id_fk" FOREIGN KEY ("kept_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_decisions" ADD CONSTRAINT "goods_decisions_goods_id_company_goods_id_fk" FOREIGN KEY ("goods_id") REFERENCES "public"."company_goods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_decisions" ADD CONSTRAINT "goods_decisions_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_decisions" ADD CONSTRAINT "goods_decisions_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_decisions" ADD CONSTRAINT "goods_decisions_witnessed_by_users_id_fk" FOREIGN KEY ("witnessed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_events" ADD CONSTRAINT "goods_events_goods_id_company_goods_id_fk" FOREIGN KEY ("goods_id") REFERENCES "public"."company_goods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_events" ADD CONSTRAINT "goods_events_decision_id_goods_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."goods_decisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_events" ADD CONSTRAINT "goods_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_photos" ADD CONSTRAINT "goods_photos_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_photos" ADD CONSTRAINT "goods_photos_goods_id_company_goods_id_fk" FOREIGN KEY ("goods_id") REFERENCES "public"."company_goods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_photos" ADD CONSTRAINT "goods_photos_decision_id_goods_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."goods_decisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_goods_compensation" ON "company_goods" USING btree ("compensation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_goods_leftover" ON "company_goods" USING btree ("shipment_id") WHERE "company_goods"."kind" = 'leftover';--> statement-breakpoint
CREATE INDEX "company_goods_shipment_idx" ON "company_goods" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "company_goods_status_idx" ON "company_goods" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "company_goods_branch_idx" ON "company_goods" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "company_goods_held_at_idx" ON "company_goods" USING btree ("held_at_id","id");--> statement-breakpoint
CREATE INDEX "company_goods_arriving_idx" ON "company_goods" USING btree ("arrive_by") WHERE "company_goods"."status" = 'awaited' and "company_goods"."late_case_id" is null;--> statement-breakpoint
CREATE INDEX "company_goods_free_idx" ON "company_goods" USING btree ("free_at") WHERE "company_goods"."status" = 'stored';--> statement-breakpoint
CREATE UNIQUE INDEX "goods_decisions_one_live" ON "goods_decisions" USING btree ("goods_id") WHERE "goods_decisions"."status" in ('waiting', 'approved');--> statement-breakpoint
CREATE INDEX "goods_decisions_goods_idx" ON "goods_decisions" USING btree ("goods_id","id");--> statement-breakpoint
CREATE INDEX "goods_events_goods_idx" ON "goods_events" USING btree ("goods_id","id");--> statement-breakpoint
CREATE INDEX "goods_photos_goods_idx" ON "goods_photos" USING btree ("goods_id");
--> statement-breakpoint
create trigger goods_events_no_change before update or delete on goods_events
  for each statement execute function is_append_only();
--> statement-breakpoint
alter table company_goods enable row level security;
--> statement-breakpoint
create policy company_goods_system on company_goods for all using ((select app_scope()) = 'system');
--> statement-breakpoint
-- الفرع الذي حمل مصروفها، والفرع الذي هي في مخزنه
create policy company_goods_read on company_goods for select using (
  (select app_sees_all())
  or branch_id = any ((select app_staff_branches())::integer[])
  or held_at_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
grant select, insert, update on company_goods to dahab_app;
--> statement-breakpoint
alter table goods_decisions enable row level security;
--> statement-breakpoint
create policy goods_decisions_system on goods_decisions for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy goods_decisions_read on goods_decisions for select
  using (exists (select 1 from company_goods g where g.id = goods_id));
--> statement-breakpoint
grant select, insert, update on goods_decisions to dahab_app;
--> statement-breakpoint
alter table goods_events enable row level security;
--> statement-breakpoint
create policy goods_events_add on goods_events for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy goods_events_read on goods_events for select using (
  (select app_scope()) = 'system' or exists (select 1 from company_goods g where g.id = goods_id));
--> statement-breakpoint
grant select, insert on goods_events to dahab_app;
--> statement-breakpoint
alter table goods_photos enable row level security;
--> statement-breakpoint
create policy goods_photos_system on goods_photos for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy goods_photos_read on goods_photos for select
  using (exists (select 1 from company_goods g where g.id = goods_id));
--> statement-breakpoint
grant select, insert on goods_photos to dahab_app;
--> statement-breakpoint
drop policy photos_read on photos;
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or user_id = (select app_user_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
  or exists (select 1 from shipment_photos sp where sp.photo_id = photos.id)
  or exists (select 1 from parcel_photos pp where pp.photo_id = photos.id)
  or exists (select 1 from opening_papers o where o.photo_id = photos.id)
  or exists (select 1 from merchant_activations a where a.photo_id = photos.id)
  or exists (select 1 from goods_photos g where g.photo_id = photos.id)
);
