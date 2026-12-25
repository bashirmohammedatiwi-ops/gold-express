CREATE TABLE "cases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"held_by_id" uuid,
	"held_by_name" text NOT NULL,
	"value" bigint NOT NULL,
	"note" text NOT NULL,
	"opened_by" uuid NOT NULL,
	"opened_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"outcome" text,
	CONSTRAINT "cases_closed" CHECK (("cases"."closed_at" is null) = ("cases"."outcome" is null))
);
--> statement-breakpoint
CREATE TABLE "courier_areas" (
	"courier_id" uuid NOT NULL,
	"area_id" integer NOT NULL,
	CONSTRAINT "courier_areas_courier_id_area_id_pk" PRIMARY KEY("courier_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "courier_days" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "courier_days_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"courier_id" uuid NOT NULL,
	"branch_id" integer NOT NULL,
	"day" date NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_count" integer DEFAULT 0 NOT NULL,
	"accepted_amount" bigint DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"witness_id" uuid,
	"witness_name" text,
	"kept_count" integer,
	"kept_value" bigint,
	"note" text,
	CONSTRAINT "courier_days_courier_day" UNIQUE("courier_id","day"),
	CONSTRAINT "courier_days_other_witness" CHECK ("courier_days"."witness_id" <> "courier_days"."courier_id"),
	CONSTRAINT "courier_days_witnessed" CHECK (("courier_days"."closed_at" is null) = ("courier_days"."witness_id" is null))
);
--> statement-breakpoint
CREATE TABLE "courier_leaves" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "courier_leaves_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"courier_id" uuid NOT NULL,
	"from_day" date NOT NULL,
	"to_day" date NOT NULL,
	"note" text,
	CONSTRAINT "courier_leaves_period" CHECK ("courier_leaves"."from_day" <= "courier_leaves"."to_day")
);
--> statement-breakpoint
CREATE TABLE "courier_setups" (
	"courier_id" uuid PRIMARY KEY NOT NULL,
	"load" integer
);
--> statement-breakpoint
CREATE TABLE "scan_sessions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scan_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"branch_id" integer NOT NULL,
	"station_id" integer,
	"courier_id" uuid,
	"trip_id" integer,
	"bag_id" integer,
	"merchant_id" integer,
	"subject" text,
	"opened_by" uuid NOT NULL,
	"opened_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"note" text,
	"scanned" integer DEFAULT 0 NOT NULL,
	"refused" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "scan_sessions_one_open" UNIQUE NULLS NOT DISTINCT("kind","branch_id","courier_id","trip_id","bag_id","merchant_id","closed_at")
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"session_id" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"code" text NOT NULL,
	"shipment_id" bigint,
	"bag_id" integer,
	"count" integer NOT NULL,
	"refusal" text,
	"message" text NOT NULL,
	"place" jsonb,
	"typed_reason" text,
	"actor_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scans_request_id_unique" UNIQUE("request_id")
);
--> statement-breakpoint
CREATE TABLE "bags" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "bags_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"from_branch_id" integer NOT NULL,
	"to_branch_id" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"trip_id" integer,
	"opened_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bags_code_unique" UNIQUE("code"),
	CONSTRAINT "bags_two_branches" CHECK ("bags"."from_branch_id" <> "bags"."to_branch_id")
);
--> statement-breakpoint
CREATE TABLE "trip_shipments" (
	"trip_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"bag_id" integer,
	"loaded_at" timestamp with time zone NOT NULL,
	"arrived_at" timestamp with time zone,
	"missed_at" timestamp with time zone,
	CONSTRAINT "trip_shipments_trip_id_shipment_id_pk" PRIMARY KEY("trip_id","shipment_id")
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "trips_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"from_branch_id" integer NOT NULL,
	"to_branch_id" integer NOT NULL,
	"driver_id" uuid NOT NULL,
	"driver_name" text NOT NULL,
	"vehicle" text,
	"is_relay" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'loading' NOT NULL,
	"expected_at" timestamp with time zone NOT NULL,
	"opened_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"arrived_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"note" text,
	CONSTRAINT "trips_two_branches" CHECK ("trips"."from_branch_id" <> "trips"."to_branch_id"),
	CONSTRAINT "trips_status_times" CHECK (("trips"."status" in ('closed', 'cancelled')) = ("trips"."closed_at" is not null)
        and ("trips"."status" not in ('on_road', 'arrived', 'closed') or "trips"."left_at" is not null)
        and ("trips"."status" not in ('arrived', 'closed') or "trips"."arrived_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "holidays_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer,
	"day" date NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "holidays_day_branch" UNIQUE NULLS NOT DISTINCT("day","branch_id")
);
--> statement-breakpoint
CREATE TABLE "work_rules" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "work_rules_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer,
	"rules" jsonb NOT NULL,
	"days_off" integer[],
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_rules_branch" UNIQUE NULLS NOT DISTINCT("branch_id")
);
--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "trip_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "bag_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "planned_courier_id" uuid;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "listed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "not_reached_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "not_reached_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "kept_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "keep_extended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "return_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_held_by_id_users_id_fk" FOREIGN KEY ("held_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_areas" ADD CONSTRAINT "courier_areas_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_areas" ADD CONSTRAINT "courier_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_days" ADD CONSTRAINT "courier_days_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_days" ADD CONSTRAINT "courier_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_days" ADD CONSTRAINT "courier_days_witness_id_users_id_fk" FOREIGN KEY ("witness_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_leaves" ADD CONSTRAINT "courier_leaves_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD CONSTRAINT "courier_setups_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_bag_id_bags_id_fk" FOREIGN KEY ("bag_id") REFERENCES "public"."bags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_sessions" ADD CONSTRAINT "scan_sessions_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_session_id_scan_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."scan_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_bag_id_bags_id_fk" FOREIGN KEY ("bag_id") REFERENCES "public"."bags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bags" ADD CONSTRAINT "bags_from_branch_id_branches_id_fk" FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bags" ADD CONSTRAINT "bags_to_branch_id_branches_id_fk" FOREIGN KEY ("to_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bags" ADD CONSTRAINT "bags_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bags" ADD CONSTRAINT "bags_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_shipments" ADD CONSTRAINT "trip_shipments_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_shipments" ADD CONSTRAINT "trip_shipments_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_shipments" ADD CONSTRAINT "trip_shipments_bag_id_bags_id_fk" FOREIGN KEY ("bag_id") REFERENCES "public"."bags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_from_branch_id_branches_id_fk" FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_to_branch_id_branches_id_fk" FOREIGN KEY ("to_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_rules" ADD CONSTRAINT "work_rules_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cases_branch_idx" ON "cases" USING btree ("branch_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "cases_one_open" ON "cases" USING btree ("shipment_id","kind") WHERE "cases"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "courier_areas_area_idx" ON "courier_areas" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "courier_days_branch_idx" ON "courier_days" USING btree ("branch_id","day");--> statement-breakpoint
CREATE INDEX "courier_leaves_courier_idx" ON "courier_leaves" USING btree ("courier_id","to_day");--> statement-breakpoint
CREATE INDEX "scan_sessions_branch_idx" ON "scan_sessions" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "scans_session_idx" ON "scans" USING btree ("session_id","id");--> statement-breakpoint
CREATE INDEX "scans_shipment_idx" ON "scans" USING btree ("session_id","shipment_id");--> statement-breakpoint
CREATE INDEX "scans_at_idx" ON "scans" USING brin ("at");--> statement-breakpoint
CREATE INDEX "bags_from_idx" ON "bags" USING btree ("from_branch_id","id");--> statement-breakpoint
CREATE INDEX "bags_to_idx" ON "bags" USING btree ("to_branch_id","id");--> statement-breakpoint
CREATE INDEX "trip_shipments_shipment_idx" ON "trip_shipments" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "trips_from_idx" ON "trips" USING btree ("from_branch_id","id");--> statement-breakpoint
CREATE INDEX "trips_to_idx" ON "trips" USING btree ("to_branch_id","id");--> statement-breakpoint
CREATE INDEX "trips_open_idx" ON "trips" USING btree ("to_branch_id","expected_at") WHERE "trips"."closed_at" is null;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_bag_id_bags_id_fk" FOREIGN KEY ("bag_id") REFERENCES "public"."bags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_planned_courier_id_users_id_fk" FOREIGN KEY ("planned_courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipments_trip_idx" ON "shipments" USING btree ("trip_id") WHERE "shipments"."trip_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_bag_idx" ON "shipments" USING btree ("bag_id") WHERE "shipments"."bag_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_planned_idx" ON "shipments" USING btree ("planned_courier_id") WHERE "shipments"."planned_courier_id" is not null;