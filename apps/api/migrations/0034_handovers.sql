CREATE TABLE "handover_items" (
	"handover_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_open" boolean DEFAULT true NOT NULL,
	"flaw" text,
	"note" text,
	CONSTRAINT "handover_items_handover_id_shipment_id_pk" PRIMARY KEY("handover_id","shipment_id")
);
--> statement-breakpoint
CREATE TABLE "handovers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "handovers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'counting' NOT NULL,
	"courier_id" uuid,
	"courier_name" text,
	"opened_by" uuid NOT NULL,
	"opened_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"confirmed_by_member" integer,
	"confirmed_by_name" text,
	"note" text,
	CONSTRAINT "handovers_times" CHECK (("handovers"."status" in ('done', 'cancelled')) = ("handovers"."ended_at" is not null)
        and ("handovers"."status" <> 'done' or "handovers"."confirmed_by_name" is not null))
);
--> statement-breakpoint
CREATE TABLE "pickups" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pickups_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"branch_id" integer NOT NULL,
	"day" date NOT NULL,
	"part" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"note" text,
	"status" text DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"asked_by" uuid,
	"asked_by_member" integer,
	"asked_by_name" text NOT NULL,
	"courier_id" uuid,
	"courier_name" text,
	"missed" text,
	"missed_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"handover_id" integer,
	CONSTRAINT "pickups_request" UNIQUE("request_id"),
	CONSTRAINT "pickups_one_asker" CHECK (num_nonnulls("pickups"."asked_by", "pickups"."asked_by_member") = 1),
	CONSTRAINT "pickups_status" CHECK (("pickups"."status" in ('done', 'cancelled')) = ("pickups"."ended_at" is not null)
        and ("pickups"."status" not in ('assigned', 'on_way') or "pickups"."courier_id" is not null)
        and ("pickups"."status" <> 'waiting' or "pickups"."courier_id" is null))
);
--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handover_id_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handovers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_confirmed_by_member_merchant_members_id_fk" FOREIGN KEY ("confirmed_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_store_id_merchant_id_stores_id_merchant_id_fk" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_asked_by_member_merchant_members_id_fk" FOREIGN KEY ("asked_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_handover_id_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handovers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickups" ADD CONSTRAINT "pickups_store_id_merchant_id_stores_id_merchant_id_fk" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "handover_items_open" ON "handover_items" USING btree ("shipment_id") WHERE "handover_items"."is_open";--> statement-breakpoint
CREATE INDEX "handovers_branch_idx" ON "handovers" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "handovers_merchant_idx" ON "handovers" USING btree ("merchant_id","id");--> statement-breakpoint
CREATE INDEX "handovers_open_idx" ON "handovers" USING btree ("branch_id","id") WHERE "handovers"."status" in ('counting', 'confirming');--> statement-breakpoint
CREATE INDEX "handovers_courier_idx" ON "handovers" USING btree ("courier_id") WHERE "handovers"."status" in ('counting', 'confirming');--> statement-breakpoint
CREATE UNIQUE INDEX "handovers_one_counting" ON "handovers" USING btree ("kind","merchant_id",coalesce("store_id", 0),"branch_id") WHERE "handovers"."status" = 'counting';--> statement-breakpoint
CREATE INDEX "pickups_branch_idx" ON "pickups" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "pickups_open_idx" ON "pickups" USING btree ("branch_id","due_at") WHERE "pickups"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "pickups_courier_idx" ON "pickups" USING btree ("courier_id") WHERE "pickups"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "pickups_one_open" ON "pickups" USING btree ("merchant_id",coalesce("store_id", 0)) WHERE "pickups"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "shipments_ready_idx" ON "shipments" USING btree ("merchant_id","store_id") WHERE "shipments"."status" = 'new';--> statement-breakpoint

-- ─── الاستلام من التاجر وتسليم راجعه: يقرؤه الفرع، ومن يعمل في متجره ───
-- من يرى شحناته وحدها لا يؤكد عدداً فيه شحنات غيره
alter table handovers enable row level security;
--> statement-breakpoint
create policy handovers_read on handovers for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
  or (merchant_id = (select app_merchant_id())
    and ((select app_member_sees_all())
      or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
    and not (select app_member_only_own()))
);
--> statement-breakpoint
create policy handovers_add on handovers for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy handovers_change on handovers for update using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table handover_items enable row level security;
--> statement-breakpoint
create policy handover_items_read on handover_items for select
  using (exists (select 1 from handovers h where h.id = handover_id));
--> statement-breakpoint
create policy handover_items_add on handover_items for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy handover_items_change on handover_items for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy handover_items_remove on handover_items for delete
  using ((select app_scope()) = 'system' and is_open);
--> statement-breakpoint
alter table pickups enable row level security;
--> statement-breakpoint
create policy pickups_read on pickups for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
  or (merchant_id = (select app_merchant_id())
    and ((select app_member_sees_all())
      or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
    and not (select app_member_only_own()))
);
--> statement-breakpoint
create policy pickups_add on pickups for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy pickups_change on pickups for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on handovers, pickups to dahab_app;
--> statement-breakpoint
grant select, insert, update, delete on handover_items to dahab_app;
