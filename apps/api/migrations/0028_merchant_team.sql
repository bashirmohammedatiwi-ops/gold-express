CREATE TABLE "merchant_devices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"person_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "merchant_member_stores" (
	"member_id" integer NOT NULL,
	"store_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	CONSTRAINT "merchant_member_stores_member_id_store_id_pk" PRIMARY KEY("member_id","store_id")
);
--> statement-breakpoint
CREATE TABLE "merchant_members" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_members_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"person_id" uuid,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"job" text NOT NULL,
	"powers" text[] NOT NULL,
	"all_stores" boolean NOT NULL,
	"only_own" boolean DEFAULT false NOT NULL,
	"discount_per_shipment" bigint NOT NULL,
	"discount_per_day" bigint NOT NULL,
	"invite_ends_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"stopped_at" timestamp with time zone,
	"stop_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_members_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "merchant_members_joined_as_someone" CHECK (("merchant_members"."joined_at" is null) = ("merchant_members"."person_id" is null)),
	CONSTRAINT "merchant_members_stop_has_reason" CHECK (("merchant_members"."stopped_at" is null) = ("merchant_members"."stop_reason" is null)),
	CONSTRAINT "merchant_members_money_covers_all" CHECK ("merchant_members"."all_stores" or not 'money.use' = any ("merchant_members"."powers"))
);
--> statement-breakpoint
CREATE TABLE "merchant_people" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"phone" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_people_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE "merchant_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"person_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"member_id" integer,
	"token_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "merchant_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "phone_clashes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "phone_clashes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"phone" text NOT NULL,
	"side" text NOT NULL,
	"full_name" text NOT NULL,
	"merchant_id" integer,
	"branch_id" integer,
	"asked_by_name" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_allowed" boolean,
	"note" text,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "phone_codes" (
	"phone" text NOT NULL,
	"purpose" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phone_codes_phone_purpose_pk" PRIMARY KEY("phone","purpose")
);
--> statement-breakpoint
ALTER TABLE "rate_counters" DROP CONSTRAINT "rate_counters_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "merchant_id" integer;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "merchant_devices" ADD CONSTRAINT "merchant_devices_person_id_merchant_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."merchant_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_member_stores" ADD CONSTRAINT "merchant_member_stores_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_member_stores" ADD CONSTRAINT "merchant_member_stores_store" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "merchant_members_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "merchant_members_person_id_merchant_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."merchant_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_sessions" ADD CONSTRAINT "merchant_sessions_person_id_merchant_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."merchant_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_sessions" ADD CONSTRAINT "merchant_sessions_device_id_merchant_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."merchant_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_sessions" ADD CONSTRAINT "merchant_sessions_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_clashes" ADD CONSTRAINT "phone_clashes_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_clashes" ADD CONSTRAINT "phone_clashes_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_clashes" ADD CONSTRAINT "phone_clashes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_devices_person_idx" ON "merchant_devices" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_members_phone" ON "merchant_members" USING btree ("merchant_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_members_owner" ON "merchant_members" USING btree ("merchant_id") WHERE "merchant_members"."job" = 'owner';--> statement-breakpoint
CREATE INDEX "merchant_members_person_idx" ON "merchant_members" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "merchant_members_by_phone_idx" ON "merchant_members" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "merchant_sessions_person_idx" ON "merchant_sessions" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "merchant_sessions_member_idx" ON "merchant_sessions" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "merchant_sessions_device_idx" ON "merchant_sessions" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "phone_clashes_phone_side" ON "phone_clashes" USING btree ("phone","side");--> statement-breakpoint
CREATE INDEX "phone_clashes_waiting_idx" ON "phone_clashes" USING btree ("id") WHERE "phone_clashes"."is_allowed" is null;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_merchant_idx" ON "audit_log" USING btree ("merchant_id","id" DESC NULLS LAST) WHERE "audit_log"."merchant_id" is not null;
--> statement-breakpoint

-- ─── من يصل إلى فريق التاجر ───
-- طلب التاجر نطاقه merchant بلا دور، فكل سياسة تسأل عن موظف في الشركة ترفضه
create function app_merchant_id() returns integer language sql stable
  as $$ select case when app_scope() = 'merchant'
    then nullif(current_setting('app.merchant_id', true), '')::integer end $$;
--> statement-breakpoint
create function app_member_id() returns integer language sql stable
  as $$ select case when app_scope() = 'merchant'
    then nullif(current_setting('app.member_id', true), '')::integer end $$;
--> statement-breakpoint
create policy merchants_read_own on merchants for select using (id = (select app_merchant_id()));
--> statement-breakpoint

-- الدخول: للنظام وحده
alter table merchant_people enable row level security;
--> statement-breakpoint
create policy merchant_people_system on merchant_people for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table merchant_devices enable row level security;
--> statement-breakpoint
create policy merchant_devices_system on merchant_devices for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table merchant_sessions enable row level security;
--> statement-breakpoint
create policy merchant_sessions_system on merchant_sessions for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table phone_codes enable row level security;
--> statement-breakpoint
create policy phone_codes_system on phone_codes for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on merchant_people, merchant_devices, merchant_sessions, phone_codes
  to dahab_app;
--> statement-breakpoint

-- الفريق: يقرؤه التاجر نفسه ومن يرى التاجر عندنا، ولا نكتب فيه نحن إلا بصلاحية النظام
alter table merchant_members enable row level security;
--> statement-breakpoint
create policy merchant_members_read on merchant_members for select using (
  (select app_scope()) = 'system'
  or merchant_id = (select app_merchant_id())
  or ((select app_is_staff()) and exists (select 1 from merchants m where m.id = merchant_id))
);
--> statement-breakpoint
create policy merchant_members_add on merchant_members for insert with check (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and job <> 'owner')
);
--> statement-breakpoint
create policy merchant_members_change on merchant_members for update using (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and job <> 'owner' and id <> (select app_member_id()))
);
--> statement-breakpoint
grant select, insert, update on merchant_members to dahab_app;
--> statement-breakpoint
alter table merchant_member_stores enable row level security;
--> statement-breakpoint
create policy merchant_member_stores_read on merchant_member_stores for select using (
  exists (select 1 from merchant_members m where m.id = member_id)
);
--> statement-breakpoint
create policy merchant_member_stores_write on merchant_member_stores for all using (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and member_id <> (select app_member_id()))
);
--> statement-breakpoint
grant select, insert, delete on merchant_member_stores to dahab_app;
--> statement-breakpoint

alter table phone_clashes enable row level security;
--> statement-breakpoint
create policy phone_clashes_all on phone_clashes for all using (
  (select app_can_for_company('system.manage'))
);
--> statement-breakpoint
grant select, insert, update on phone_clashes to dahab_app;
--> statement-breakpoint

-- سجل الفريق: يقرأ التاجر ما كُتب باسمه، ولا يكتب باسم غيره
create policy audit_read_own_merchant on audit_log for select
  using (merchant_id = (select app_merchant_id()));
--> statement-breakpoint
create policy audit_append_own_merchant on audit_log for insert with check (
  merchant_id = (select app_merchant_id()) and member_id = (select app_member_id())
  and actor_id is null
);
--> statement-breakpoint

-- لكل تاجر مسجل صاحب حساب، يفعّله برمز على هاتفه
insert into merchant_members
  (merchant_id, full_name, phone, job, powers, all_stores, discount_per_shipment, discount_per_day)
select id, name, phone, 'owner',
  array['fee.read', 'amount.approve', 'claims.open', 'exports.download', 'money.use', 'team.manage'],
  true, 0, 0
from merchants;
