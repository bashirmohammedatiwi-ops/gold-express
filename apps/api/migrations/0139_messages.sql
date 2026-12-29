CREATE TABLE "announcements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "announcements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"title" text NOT NULL,
	"text" text NOT NULL,
	"region_id" integer,
	"branch_id" integer,
	"audience" text NOT NULL,
	"merchant_ids" integer[] DEFAULT '{}' NOT NULL,
	"by_phone" boolean NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"note" text,
	"merchants" integer,
	"people" integer,
	"phones" integer,
	CONSTRAINT "announcements_one_place" CHECK (num_nonnulls("announcements"."region_id", "announcements"."branch_id") <= 1),
	CONSTRAINT "announcements_other_decides" CHECK ("announcements"."status" = 'refused' or "announcements"."decided_by" <> "announcements"."prepared_by"),
	CONSTRAINT "announcements_decided" CHECK (("announcements"."status" = 'waiting') = ("announcements"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "message_days" (
	"day" date NOT NULL,
	"branch_id" integer NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL,
	"parts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "message_days_day_branch_id_pk" PRIMARY KEY("day","branch_id")
);
--> statement-breakpoint
CREATE TABLE "message_stops" (
	"phone" text PRIMARY KEY NOT NULL,
	"by" text NOT NULL,
	"user_id" uuid,
	"user_name" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_stops_staff_named" CHECK (("message_stops"."by" = 'staff') = ("message_stops"."user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"moment" text PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"is_on" boolean NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_by_name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phone_messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "phone_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"moment" text,
	"shipment_id" bigint,
	"announcement_id" integer,
	"merchant_id" integer,
	"branch_id" integer NOT NULL,
	"phone" text NOT NULL,
	"text" text NOT NULL,
	"parts" integer NOT NULL,
	"day" date DEFAULT (now() at time zone 'Asia/Baghdad')::date NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phone_messages_about_one" CHECK (num_nonnulls("phone_messages"."shipment_id", "phone_messages"."announcement_id") = 1
        and ("phone_messages"."moment" is null) = ("phone_messages"."shipment_id" is null)
        and ("phone_messages"."merchant_id" is null) = ("phone_messages"."announcement_id" is null)),
	CONSTRAINT "phone_messages_reason" CHECK ("phone_messages"."status" not in ('failed', 'skipped') or "phone_messages"."reason" is not null)
);
--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_days" ADD CONSTRAINT "message_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_stops" ADD CONSTRAINT "message_stops_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_messages" ADD CONSTRAINT "phone_messages_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_messages" ADD CONSTRAINT "phone_messages_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_messages" ADD CONSTRAINT "phone_messages_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_messages" ADD CONSTRAINT "phone_messages_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcements_waiting_idx" ON "announcements" USING btree ("id") WHERE "announcements"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "message_stops_at_idx" ON "message_stops" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "phone_messages_once" ON "phone_messages" USING btree ("shipment_id","moment","day");--> statement-breakpoint
CREATE UNIQUE INDEX "phone_messages_announcement" ON "phone_messages" USING btree ("announcement_id","merchant_id");--> statement-breakpoint
CREATE INDEX "phone_messages_branch_idx" ON "phone_messages" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "phone_messages_phone_idx" ON "phone_messages" USING btree ("phone","id");--> statement-breakpoint
CREATE INDEX "phone_messages_due_idx" ON "phone_messages" USING btree ("next_at") WHERE "phone_messages"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "phone_messages_open_idx" ON "phone_messages" USING btree ("shipment_id") WHERE "phone_messages"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "phone_messages_sending_idx" ON "phone_messages" USING btree ("sent_at") WHERE "phone_messages"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "phone_messages_failed_idx" ON "phone_messages" USING btree ("branch_id","id") WHERE "phone_messages"."status" = 'failed';
--> statement-breakpoint
-- ===== من هنا بخط اليد =====
alter table message_templates enable row level security;
--> statement-breakpoint
create policy message_templates_system on message_templates for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy message_templates_read on message_templates for select
  using ((select app_is_staff()));
--> statement-breakpoint
-- النص واحد للشركة كلها
create policy message_templates_write on message_templates for all
  using ((select app_can_for_company('messages.manage')));
--> statement-breakpoint
alter table announcements enable row level security;
--> statement-breakpoint
create policy announcements_system on announcements for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy announcements_staff on announcements for all using (
  (select app_is_staff()) and (select app_may(array['messages.manage']))
  and ((select app_sees_all()) or region_id = (select app_region_id())
    or branch_id = any ((select app_staff_branches())::integer[]))
);
--> statement-breakpoint
alter table phone_messages enable row level security;
--> statement-breakpoint
create policy phone_messages_system on phone_messages for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy phone_messages_read on phone_messages for select using (
  (select app_is_staff())
  and (select app_may(array['messages.manage', 'tickets.work', 'audit.read']))
  and ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]))
);
--> statement-breakpoint
create policy phone_messages_retry on phone_messages for update using (
  (select app_is_staff()) and (select app_may(array['messages.manage']))
  and ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]))
);
--> statement-breakpoint
alter table message_stops enable row level security;
--> statement-breakpoint
create policy message_stops_system on message_stops for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy message_stops_read on message_stops for select using (
  (select app_is_staff())
  and (select app_may(array['messages.manage', 'tickets.work', 'audit.read']))
);
--> statement-breakpoint
create policy message_stops_write on message_stops for all using (
  (select app_is_staff()) and (select app_may(array['messages.manage', 'tickets.work']))
);
--> statement-breakpoint
alter table message_days enable row level security;
--> statement-breakpoint
create policy message_days_system on message_days for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy message_days_read on message_days for select using (
  (select app_is_staff())
  and ((select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]))
);
--> statement-breakpoint
grant select, insert, update on message_templates, announcements, message_days to dahab_app;
--> statement-breakpoint
grant select, insert, update, delete on phone_messages, message_stops to dahab_app;
