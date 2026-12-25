CREATE TABLE "agreement_rates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agreement_rates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"agreement_id" integer NOT NULL,
	"origin_branch_id" integer,
	"area_id" integer,
	"governorate" text,
	"is_center" boolean,
	"fee" bigint NOT NULL,
	CONSTRAINT "agreement_rates_target" UNIQUE NULLS NOT DISTINCT("agreement_id","origin_branch_id","area_id","governorate","is_center"),
	CONSTRAINT "agreement_rates_fee_positive" CHECK ("agreement_rates"."fee" > 0),
	CONSTRAINT "agreement_rates_one_target" CHECK (("agreement_rates"."area_id" is null or "agreement_rates"."governorate" is null)
        and ("agreement_rates"."is_center" is null or "agreement_rates"."governorate" is not null))
);
--> statement-breakpoint
CREATE TABLE "agreements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agreements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"return_fee" bigint,
	"reason" text NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"impact" jsonb,
	CONSTRAINT "agreements_other_decides" CHECK ("agreements"."status" = 'rejected' or "agreements"."decided_by" <> "agreements"."prepared_by"),
	CONSTRAINT "agreements_decided" CHECK (("agreements"."status" = 'pending') = ("agreements"."decided_at" is null)),
	CONSTRAINT "agreements_starts" CHECK ("agreements"."status" <> 'agreed' or "agreements"."starts_at" is not null),
	CONSTRAINT "agreements_return_fee_positive" CHECK ("agreements"."return_fee" >= 0),
	CONSTRAINT "agreements_period" CHECK ("agreements"."ends_at" >= "agreements"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "price_list_links" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_list_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"price_list_id" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	CONSTRAINT "price_list_links_other_decides" CHECK ("price_list_links"."status" = 'rejected' or "price_list_links"."decided_by" <> "price_list_links"."prepared_by"),
	CONSTRAINT "price_list_links_decided" CHECK (("price_list_links"."status" = 'pending') = ("price_list_links"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"action" text NOT NULL,
	"entity_id" text,
	"entity_label" text,
	"region_id" integer,
	"branch_id" integer,
	"before" jsonb,
	"after" jsonb,
	"ip" text,
	"user_agent" text,
	CONSTRAINT "audit_log_id_at_pk" PRIMARY KEY("id","at")
) PARTITION BY RANGE ("at");
--> statement-breakpoint
CREATE TABLE "customer_card_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"shares_addresses" boolean DEFAULT true NOT NULL,
	"user_searches_per_minute" integer DEFAULT 30 NOT NULL,
	"user_searches_per_day" integer DEFAULT 1000 NOT NULL,
	"merchant_searches_per_day" integer DEFAULT 50 NOT NULL,
	"unused_searches_alert" integer DEFAULT 30 NOT NULL,
	"unsaved_per_day" integer DEFAULT 10 NOT NULL,
	"awaiting_pickup" integer DEFAULT 20 NOT NULL,
	"never_picked_up" integer DEFAULT 60 NOT NULL,
	CONSTRAINT "customer_card_settings_one_row" CHECK ("customer_card_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "customer_lookups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid NOT NULL,
	"merchant_id" integer NOT NULL,
	"masked_phone" text NOT NULL,
	"phone_fingerprint" text NOT NULL,
	"source" text NOT NULL,
	"accepted_at" timestamp with time zone,
	"shipment_id" bigint
);
--> statement-breakpoint
CREATE TABLE "areas" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "areas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"governorate" text NOT NULL,
	"name" text NOT NULL,
	"is_center" boolean NOT NULL,
	"branch_id" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"branch_id" integer NOT NULL,
	"price_list_id" integer,
	"address" text,
	"goods_type" text,
	"allow_open" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"stop_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchants_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stores_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"address" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stores_id_merchant" UNIQUE("id","merchant_id")
);
--> statement-breakpoint
CREATE TABLE "module_switches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "module_switches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"module" text NOT NULL,
	"branch_id" integer,
	"enabled" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "module_switches_module_branch" UNIQUE NULLS NOT DISTINCT("module","branch_id")
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "branches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	"governorate" text NOT NULL,
	"region_id" integer,
	"phone" text,
	"address" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branches_code_unique" UNIQUE("code"),
	CONSTRAINT "branches_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "regions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "regions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "stations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"address" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stations_id_branch" UNIQUE("id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "branch_ownerships" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "branch_ownerships_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	CONSTRAINT "branch_ownerships_period" CHECK ("branch_ownerships"."ends_at" > "branch_ownerships"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "parties" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "parties_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parties_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "fee_shares" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fee_shares_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"branch_id" integer,
	"is_center" boolean NOT NULL,
	"destination_share" bigint NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fee_shares_positive" CHECK ("fee_shares"."destination_share" >= 0)
);
--> statement-breakpoint
CREATE TABLE "price_floors" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_floors_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"origin_branch_id" integer,
	"governorate" text,
	"is_center" boolean,
	"min_fee" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_floors_target" UNIQUE NULLS NOT DISTINCT("kind","origin_branch_id","governorate","is_center"),
	CONSTRAINT "price_floors_positive" CHECK ("price_floors"."min_fee" >= 0),
	CONSTRAINT "price_floors_kind_target" CHECK (case "price_floors"."kind"
        when 'delivery' then "price_floors"."governorate" is not null and "price_floors"."is_center" is not null
        else num_nonnulls("price_floors"."origin_branch_id", "price_floors"."governorate", "price_floors"."is_center") = 0 end)
);
--> statement-breakpoint
CREATE TABLE "price_lists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_lists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_lists_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "price_requests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"price_list_id" integer NOT NULL,
	"origin_branch_id" integer,
	"governorate" text NOT NULL,
	"is_center" boolean NOT NULL,
	"fee" bigint NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	CONSTRAINT "price_requests_other_decides" CHECK ("price_requests"."status" = 'rejected' or "price_requests"."decided_by" <> "price_requests"."prepared_by"),
	CONSTRAINT "price_requests_decided" CHECK (("price_requests"."status" = 'pending') = ("price_requests"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "prices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"price_list_id" integer,
	"origin_branch_id" integer,
	"governorate" text NOT NULL,
	"is_center" boolean NOT NULL,
	"fee" bigint,
	"effective_from" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prices_fee_positive" CHECK ("prices"."fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "role_scopes" (
	"role" text NOT NULL,
	"scope" text NOT NULL,
	CONSTRAINT "role_scopes_role_scope_pk" PRIMARY KEY("role","scope")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"hint" text NOT NULL,
	"permissions" text[] NOT NULL,
	"grants" text[] NOT NULL,
	"requires_mfa" boolean NOT NULL,
	"is_staff" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_label_unique" UNIQUE("label")
);
--> statement-breakpoint
CREATE TABLE "branch_days" (
	"day" date NOT NULL,
	"branch_id" integer NOT NULL,
	"created" integer DEFAULT 0 NOT NULL,
	"out_for_delivery" integer DEFAULT 0 NOT NULL,
	"delivered" integer DEFAULT 0 NOT NULL,
	"delivered_of_out" integer DEFAULT 0 NOT NULL,
	"forced" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"returned" integer DEFAULT 0 NOT NULL,
	"collected" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "branch_days_day_branch_id_pk" PRIMARY KEY("day","branch_id")
);
--> statement-breakpoint
CREATE TABLE "processed_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"operation" text NOT NULL,
	"shipment_id" bigint,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_events" (
	"id" bigint GENERATED ALWAYS AS IDENTITY (sequence name "shipment_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"shipment_id" bigint NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"branch_id" integer,
	"station_id" integer,
	"reason" text,
	"note" text,
	"lat" double precision,
	"lng" double precision,
	"details" jsonb,
	CONSTRAINT "shipment_events_id_at_pk" PRIMARY KEY("id","at")
) PARTITION BY RANGE ("at");
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"number" text NOT NULL,
	"tracking_token" text NOT NULL,
	"merchant_id" integer NOT NULL,
	"merchant_name" text NOT NULL,
	"store_id" integer,
	"store_name" text,
	"reference" text,
	"recipient_name" text,
	"recipient_phone" text NOT NULL,
	"recipient_phone2" text,
	"governorate" text NOT NULL,
	"area_id" integer,
	"address" text NOT NULL,
	"cod_amount" bigint NOT NULL,
	"declared_value" bigint,
	"pieces" integer NOT NULL,
	"description" text,
	"notes" text,
	"allow_open" boolean NOT NULL,
	"fee" bigint,
	"fee_source" text,
	"agreement_id" integer,
	"price_list_id" integer,
	"destination_share" bigint,
	"status" text DEFAULT 'new' NOT NULL,
	"direction" text DEFAULT 'forward' NOT NULL,
	"origin_branch_id" integer NOT NULL,
	"destination_branch_id" integer,
	"current_branch_id" integer NOT NULL,
	"next_branch_id" integer,
	"station_id" integer,
	"holder_type" text DEFAULT 'merchant' NOT NULL,
	"holder_user_id" uuid,
	"holder_name" text,
	"courier_id" uuid,
	"courier_name" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"went_out_at" timestamp with time zone,
	"attempt_failed_at" timestamp with time zone,
	"was_forced" boolean DEFAULT false NOT NULL,
	"address_failed_at" timestamp with time zone,
	"failure_reason" text,
	"postponed_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_number_unique" UNIQUE("number"),
	CONSTRAINT "shipments_cod_positive" CHECK ("shipments"."cod_amount" >= 0 and "shipments"."declared_value" >= 0),
	CONSTRAINT "shipments_fee_with_area" CHECK (("shipments"."fee" is null) = ("shipments"."area_id" is null)
        and ("shipments"."fee" is null) = ("shipments"."destination_share" is null)
        and ("shipments"."fee" is null) = ("shipments"."fee_source" is null)
        and "shipments"."destination_share" >= 0)
);
--> statement-breakpoint
CREATE TABLE "known_devices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "known_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "login_throttle" (
	"key" text PRIMARY KEY NOT NULL,
	"failures" integer NOT NULL,
	"since" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_counters" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"since" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"mfa_passed_at" timestamp with time zone,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "user_secrets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"password_issued_by" uuid,
	"totp_secret" text,
	"totp_last_step" bigint,
	"mfa_reset_by" uuid
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"role" text NOT NULL,
	"scope" text NOT NULL,
	"region_id" integer,
	"branch_id" integer,
	"station_id" integer,
	"employer_id" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"mfa_enabled_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_phone_unique" UNIQUE("phone"),
	CONSTRAINT "users_scope_matches_place" CHECK (case "users"."scope"
        when 'company' then "users"."region_id" is null and "users"."branch_id" is null
        when 'region' then "users"."region_id" is not null and "users"."branch_id" is null
        when 'branch' then "users"."branch_id" is not null and "users"."region_id" is null
        else false end)
);
--> statement-breakpoint
ALTER TABLE "agreement_rates" ADD CONSTRAINT "agreement_rates_agreement_id_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."agreements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_rates" ADD CONSTRAINT "agreement_rates_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_rates" ADD CONSTRAINT "agreement_rates_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_store_of_merchant" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_links" ADD CONSTRAINT "price_list_links_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_links" ADD CONSTRAINT "price_list_links_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_links" ADD CONSTRAINT "price_list_links_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_links" ADD CONSTRAINT "price_list_links_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD CONSTRAINT "customer_lookups_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD CONSTRAINT "customer_lookups_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD CONSTRAINT "customer_lookups_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "areas" ADD CONSTRAINT "areas_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_switches" ADD CONSTRAINT "module_switches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_ownerships" ADD CONSTRAINT "branch_ownerships_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_ownerships" ADD CONSTRAINT "branch_ownerships_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_shares" ADD CONSTRAINT "fee_shares_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_floors" ADD CONSTRAINT "price_floors_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_scopes" ADD CONSTRAINT "role_scopes_role_roles_key_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_days" ADD CONSTRAINT "branch_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD CONSTRAINT "processed_requests_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD CONSTRAINT "processed_requests_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_agreement_id_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."agreements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_destination_branch_id_branches_id_fk" FOREIGN KEY ("destination_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_current_branch_id_branches_id_fk" FOREIGN KEY ("current_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_next_branch_id_branches_id_fk" FOREIGN KEY ("next_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_holder_user_id_users_id_fk" FOREIGN KEY ("holder_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_store_of_merchant" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "known_devices" ADD CONSTRAINT "known_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_counters" ADD CONSTRAINT "rate_counters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_secrets" ADD CONSTRAINT "user_secrets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_secrets" ADD CONSTRAINT "user_secrets_password_issued_by_users_id_fk" FOREIGN KEY ("password_issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_secrets" ADD CONSTRAINT "user_secrets_mfa_reset_by_users_id_fk" FOREIGN KEY ("mfa_reset_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_employer_id_parties_id_fk" FOREIGN KEY ("employer_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_station_in_branch" FOREIGN KEY ("station_id","branch_id") REFERENCES "public"."stations"("id","branch_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_allows_scope" FOREIGN KEY ("role","scope") REFERENCES "public"."role_scopes"("role","scope") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agreements_merchant_idx" ON "agreements" USING btree ("merchant_id","status");--> statement-breakpoint
CREATE INDEX "agreements_pending_idx" ON "agreements" USING btree ("id") WHERE "agreements"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "price_list_links_one_pending" ON "price_list_links" USING btree ("merchant_id") WHERE "price_list_links"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "audit_log_branch_idx" ON "audit_log" USING btree ("branch_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_region_idx" ON "audit_log" USING btree ("region_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_mfa_resets_idx" ON "audit_log" USING btree ("at") WHERE "audit_log"."action" = 'user.mfa_reset';--> statement-breakpoint
CREATE INDEX "customer_lookups_actor_idx" ON "customer_lookups" USING btree ("actor_id","at");--> statement-breakpoint
CREATE INDEX "customer_lookups_merchant_idx" ON "customer_lookups" USING btree ("merchant_id","at");--> statement-breakpoint
CREATE INDEX "customer_lookups_phone_idx" ON "customer_lookups" USING btree ("phone_fingerprint");--> statement-breakpoint
CREATE INDEX "customer_lookups_at_idx" ON "customer_lookups" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "areas_governorate_name" ON "areas" USING btree ("governorate","name");--> statement-breakpoint
CREATE INDEX "merchants_branch_idx" ON "merchants" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "stores_branch_idx" ON "stores" USING btree ("branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stores_merchant_name" ON "stores" USING btree ("merchant_id","name");--> statement-breakpoint
CREATE INDEX "branches_region_idx" ON "branches" USING btree ("region_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stations_branch_name" ON "stations" USING btree ("branch_id","name");--> statement-breakpoint
CREATE INDEX "branch_ownerships_party_idx" ON "branch_ownerships" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "fee_shares_lookup_idx" ON "fee_shares" USING btree ("is_center","branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "price_requests_one_pending" ON "price_requests" USING btree ("price_list_id",coalesce("origin_branch_id", 0),"governorate","is_center") WHERE "price_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "prices_lookup_idx" ON "prices" USING btree ("governorate","is_center","price_list_id");--> statement-breakpoint
CREATE INDEX "shipment_events_shipment_idx" ON "shipment_events" USING btree ("shipment_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_merchant_reference" ON "shipments" USING btree ("merchant_id","reference");--> statement-breakpoint
CREATE INDEX "shipments_reference_idx" ON "shipments" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "shipments_phone_idx" ON "shipments" USING btree ("recipient_phone");--> statement-breakpoint
CREATE INDEX "shipments_phone2_idx" ON "shipments" USING btree ("recipient_phone2") WHERE "shipments"."recipient_phone2" is not null;--> statement-breakpoint
CREATE INDEX "shipments_merchant_idx" ON "shipments" USING btree ("merchant_id","id");--> statement-breakpoint
CREATE INDEX "shipments_merchant_created_idx" ON "shipments" USING btree ("merchant_id","created_at");--> statement-breakpoint
CREATE INDEX "shipments_merchant_open_idx" ON "shipments" USING btree ("merchant_id") WHERE "shipments"."status" in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery');--> statement-breakpoint
CREATE INDEX "shipments_area_created_idx" ON "shipments" USING btree ("area_id","created_at","merchant_id","store_id","origin_branch_id");--> statement-breakpoint
CREATE INDEX "shipments_status_idx" ON "shipments" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "shipments_origin_idx" ON "shipments" USING btree ("origin_branch_id","id");--> statement-breakpoint
CREATE INDEX "shipments_destination_idx" ON "shipments" USING btree ("destination_branch_id","id");--> statement-breakpoint
CREATE INDEX "shipments_destination_merchant_idx" ON "shipments" USING btree ("destination_branch_id","merchant_id","id");--> statement-breakpoint
CREATE INDEX "shipments_holder_idx" ON "shipments" USING btree ("holder_user_id") WHERE "shipments"."holder_user_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_station_idx" ON "shipments" USING btree ("station_id") WHERE "shipments"."station_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_open_idx" ON "shipments" USING btree ("current_branch_id","status","status_changed_at") WHERE "shipments"."status" in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery');--> statement-breakpoint
CREATE INDEX "shipments_delivered_idx" ON "shipments" USING btree ("current_branch_id","status_changed_at") WHERE "shipments"."status" = 'delivered';--> statement-breakpoint
CREATE INDEX "shipments_needs_area_idx" ON "shipments" USING btree ("id") WHERE "shipments"."area_id" is null;--> statement-breakpoint
CREATE INDEX "known_devices_user_idx" ON "known_devices" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "recovery_codes_user_code" ON "recovery_codes" USING btree ("user_id","code_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "users_branch_idx" ON "users" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "users_region_idx" ON "users" USING btree ("region_id");