CREATE TABLE "carrier_devices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carrier_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "carrier_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "carrier_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "carrier_users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"carrier_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"job" text NOT NULL,
	"password_hash" text,
	"temporary_until" timestamp with time zone,
	"added_by_name" text NOT NULL,
	"invite_ends_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"stopped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "photos" DROP CONSTRAINT "photos_one_sender";--> statement-breakpoint
ALTER TABLE "shipment_photos" ALTER COLUMN "courier_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_updates" ADD COLUMN "by_name" text;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "carrier_user_id" uuid;--> statement-breakpoint
ALTER TABLE "carrier_devices" ADD CONSTRAINT "carrier_devices_user_id_carrier_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."carrier_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_sessions" ADD CONSTRAINT "carrier_sessions_user_id_carrier_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."carrier_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_sessions" ADD CONSTRAINT "carrier_sessions_device_id_carrier_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."carrier_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_users" ADD CONSTRAINT "carrier_users_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_devices_user_idx" ON "carrier_devices" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "carrier_sessions_user_idx" ON "carrier_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "carrier_sessions_device_idx" ON "carrier_sessions" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_users_phone" ON "carrier_users" USING btree ("phone") WHERE "carrier_users"."stopped_at" is null;--> statement-breakpoint
CREATE INDEX "carrier_users_carrier_idx" ON "carrier_users" USING btree ("carrier_id");--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_carrier_user_id_carrier_users_id_fk" FOREIGN KEY ("carrier_user_id") REFERENCES "public"."carrier_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_parcels_carrier_idx" ON "carrier_parcels" USING btree ("carrier_id","id");--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_one_sender" CHECK (num_nonnulls("photos"."member_id", "photos"."user_id", "photos"."carrier_user_id") = 1);--> statement-breakpoint
ALTER TABLE "shipment_photos" ADD CONSTRAINT "shipment_photos_has_sender" CHECK ("shipment_photos"."courier_id" is not null or "shipment_photos"."photo_id" is not null);--> statement-breakpoint

-- ------------------------------------------------------------------ بيدنا، لا من drizzle
-- من في البوابة نطاقه carrier بلا دور، فكل سياسة تسأل عن موظف أو تاجر ترفضه، وما يراه مكتوب هنا
create function app_carrier_id() returns integer language sql stable
  as $$ select case when app_scope() = 'carrier'
    then nullif(current_setting('app.carrier_id', true), '')::integer end $$;

-- الدخول للنظام وحده. وقائمة المستخدمين لشركتهم ولمن يدير الشركات من الإدارة
alter table carrier_users enable row level security;
create policy carrier_users_system on carrier_users for all using ((select app_scope()) = 'system');
create policy carrier_users_read on carrier_users for select using (
  carrier_id = (select app_carrier_id()) or (select app_can_for_company('partners.write'))
);
grant select, insert, update on carrier_users to dahab_app;
alter table carrier_devices enable row level security;
create policy carrier_devices_system on carrier_devices for all
  using ((select app_scope()) = 'system');
grant select, insert, update, delete on carrier_devices to dahab_app;
alter table carrier_sessions enable row level security;
create policy carrier_sessions_system on carrier_sessions for all
  using ((select app_scope()) = 'system');
grant select, insert, update, delete on carrier_sessions to dahab_app;

-- الشحنات من هنا وحده: لا سياسة لهذا النطاق على shipments ولا على carrier_parcels.
-- الزبون يظهر ما دامت الشحنة عندها، ويختفي حين تنتهي أو تقول إنها أعادتها، ومن قسم أخذ زبونه غيره
create view carrier_portal_parcels with (security_barrier = true) as
  select p.id, p.shipment_id, s.number, p.status,
    -- ما خرج من عهدتها رجع إلينا، ولو سلّمه مندوبنا بعدها
    case
      when p.status <> 'ended' then 'open'
      when s.carrier_id is distinct from p.carrier_id then 'returned'
      when s.status in ('delivered', 'lost') then s.status
      else 'returned'
    end as state,
    case
      when p.status = 'given' then 'waiting'
      when p.status = 'ended' then 'ended'
      when p.said_returned_at is not null then 'on_way_back'
      when s.return_decided_at is not null then 'to_return'
      else 'with_you'
    end as place,
    s.governorate, a.name as area_name, s.cod_amount as cod, s.pieces::integer as pieces,
    s.split_from_id is not null as is_part,
    s.attempt_failed_at is not null as was_tried,
    case when p.status = 'held' then s.postponed_to end as postponed_to,
    b.given_at, p.last_code, p.heard_at, p.ended_at,
    case when shown.yes then s.recipient_name end as recipient_name,
    case when shown.yes then s.recipient_phone end as recipient_phone,
    case when shown.yes then s.recipient_phone2 end as recipient_phone2,
    case when shown.yes then s.address end as address,
    case when shown.yes then s.description end as description,
    case when shown.yes then s.notes end as notes,
    case when shown.yes then s.allow_open end as allow_open
  from carrier_parcels p
  join shipments s on s.id = p.shipment_id
  join carrier_batches b on b.id = p.batch_id
  left join areas a on a.id = s.area_id
  cross join lateral (
    select p.status in ('given', 'held') and p.said_returned_at is null
      and s.split_from_id is null as yes
  ) shown
  where p.carrier_id = (select app_carrier_id()) and p.status in ('given', 'held', 'ended');
grant select on carrier_portal_parcels to dahab_app;

-- حسابها ومطابقته وما قالته: قراءة، ولها وحدها. الكتابة للخدمة بعد فحوصها
create policy merchants_read_own_carrier on merchants for select
  using (id = (select app_carrier_id()));
create policy carrier_prices_read_own on carrier_prices for select
  using (carrier_id = (select app_carrier_id()));
create policy carrier_updates_read_own on carrier_updates for select
  using (carrier_id = (select app_carrier_id()));
create policy carrier_lines_read_own on carrier_lines for select
  using (carrier_id = (select app_carrier_id()));
create policy carrier_settlements_read_own on carrier_settlements for select
  using (carrier_id = (select app_carrier_id()));
create policy carrier_reconciliations_read_own on carrier_reconciliations for select
  using (carrier_id = (select app_carrier_id()));
create policy carrier_reconciliation_rows_read_own on carrier_reconciliation_rows for select
  using (carrier_id = (select app_carrier_id()));
