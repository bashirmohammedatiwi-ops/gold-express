CREATE TABLE "branch_routes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "branch_routes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"from_branch_id" integer NOT NULL,
	"to_branch_id" integer NOT NULL,
	"carried_by" text NOT NULL,
	"hauler_name" text,
	"driver_id" uuid,
	"cost_center" integer NOT NULL,
	"cost_outskirts" integer NOT NULL,
	"cost_trip" integer DEFAULT 0 NOT NULL,
	"days" integer[] DEFAULT '{}' NOT NULL,
	"leaves_at" text,
	"hours" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_routes_two_branches" CHECK ("branch_routes"."from_branch_id" <> "branch_routes"."to_branch_id"),
	CONSTRAINT "branch_routes_costs" CHECK ("branch_routes"."cost_center" >= 0 and "branch_routes"."cost_outskirts" >= 0 and "branch_routes"."cost_trip" >= 0),
	CONSTRAINT "branch_routes_hauler" CHECK (("branch_routes"."carried_by" = 'courier') = ("branch_routes"."hauler_name" is null))
);
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "carried_by" text DEFAULT 'courier' NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "hauler_name" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "center_count" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "outskirts_count" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "route_cost" bigint;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "cost" bigint;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "cost_note" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "cost_by_name" text;--> statement-breakpoint
ALTER TABLE "branch_routes" ADD CONSTRAINT "branch_routes_from_branch_id_branches_id_fk" FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_routes" ADD CONSTRAINT "branch_routes_to_branch_id_branches_id_fk" FOREIGN KEY ("to_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_routes" ADD CONSTRAINT "branch_routes_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "branch_routes_way_unique" ON "branch_routes" USING btree ("from_branch_id","to_branch_id");--> statement-breakpoint
CREATE INDEX "branch_routes_to_idx" ON "branch_routes" USING btree ("to_branch_id");--> statement-breakpoint
CREATE INDEX "trips_left_idx" ON "trips" USING btree ("left_at");--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_cost_reason" CHECK ("trips"."cost" >= 0 and ("trips"."cost_note" is null) = ("trips"."cost_by_name" is null)
        and ("trips"."cost_note" is not null or "trips"."cost" is not distinct from "trips"."route_cost"));
--> statement-breakpoint

-- ===== من هنا بخط اليد =====
alter table branch_routes enable row level security;
--> statement-breakpoint
-- يراه فرع الانطلاق وفرع الوصول. وكلفته على الشركة، فتكتبها الإدارة العامة وحدها
create policy branch_routes_read on branch_routes for select
  using (app_in_branch(from_branch_id) or app_in_branch(to_branch_id));
--> statement-breakpoint
create policy branch_routes_insert on branch_routes for insert
  with check ((select app_can_for_company('branches.write')));
--> statement-breakpoint
create policy branch_routes_update on branch_routes for update
  using ((select app_can_for_company('branches.write')));
--> statement-breakpoint
grant select, insert, update on branch_routes to dahab_app;
