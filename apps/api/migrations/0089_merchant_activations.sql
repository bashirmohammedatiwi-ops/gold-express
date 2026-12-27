CREATE TABLE "merchant_activations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_activations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"phone" text NOT NULL,
	"contract_phone" text NOT NULL,
	"started_by" uuid NOT NULL,
	"started_by_name" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"set_up_at" timestamp with time zone,
	"photo_id" integer,
	"photo_hash" text,
	"sent_by" uuid,
	"sent_at" timestamp with time zone,
	"tries" integer DEFAULT 0 NOT NULL,
	"tried_at" timestamp with time zone,
	"is_approved" boolean,
	"note" text,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "merchant_activations_photo_hash_unique" UNIQUE("photo_hash"),
	CONSTRAINT "merchant_activations_approved_whole" CHECK ("merchant_activations"."is_approved" is not true or ("merchant_activations"."set_up_at" is not null and "merchant_activations"."photo_id" is not null)),
	CONSTRAINT "merchant_activations_decided" CHECK (("merchant_activations"."decided_at" is null) = ("merchant_activations"."is_approved" is null))
);
--> statement-breakpoint
CREATE TABLE "payee_requests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payee_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"method" text NOT NULL,
	"receivers" text[] NOT NULL,
	"asked_by_name" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"tried_at" timestamp with time zone,
	"is_approved" boolean,
	"note" text,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "payee_requests_decided" CHECK (("payee_requests"."decided_at" is null) = ("payee_requests"."is_approved" is null))
);
--> statement-breakpoint
ALTER TABLE "merchant_people" ADD COLUMN "temporary_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "merchant_people" ADD COLUMN "totp_secret" text;--> statement-breakpoint
ALTER TABLE "merchant_people" ADD COLUMN "totp_last_step" integer;--> statement-breakpoint
ALTER TABLE "merchant_people" ADD COLUMN "totp_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "owner_held_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "merchant_activations" ADD CONSTRAINT "merchant_activations_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_activations" ADD CONSTRAINT "merchant_activations_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_activations" ADD CONSTRAINT "merchant_activations_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_activations" ADD CONSTRAINT "merchant_activations_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_activations" ADD CONSTRAINT "merchant_activations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payee_requests" ADD CONSTRAINT "payee_requests_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payee_requests" ADD CONSTRAINT "payee_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_activations_merchant_idx" ON "merchant_activations" USING btree ("merchant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_activations_one_open" ON "merchant_activations" USING btree ("merchant_id") WHERE "merchant_activations"."decided_at" is null;--> statement-breakpoint
CREATE INDEX "merchant_activations_waiting_idx" ON "merchant_activations" USING btree ("sent_at") WHERE "merchant_activations"."decided_at" is null and "merchant_activations"."sent_at" is not null;--> statement-breakpoint
CREATE INDEX "merchant_activations_photo_idx" ON "merchant_activations" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "payee_requests_merchant_idx" ON "payee_requests" USING btree ("merchant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payee_requests_one_open" ON "payee_requests" USING btree ("merchant_id") WHERE "payee_requests"."decided_at" is null;
--> statement-breakpoint
alter table merchant_activations enable row level security;
--> statement-breakpoint
-- من يرى التاجر عندنا. التاجر نفسه يرى من تطبيقه أن حسابه ينتظر، ولا يرى جوابنا
create policy merchant_activations_read on merchant_activations for select using (
  (select app_scope()) = 'system'
  or ((select app_member_id()) is null and exists (select 1 from merchants m where m.id = merchant_id)));
--> statement-breakpoint
create policy merchant_activations_write on merchant_activations for all
  using ((select app_scope()) = 'system') with check ((select app_scope()) = 'system');
--> statement-breakpoint
alter table payee_requests enable row level security;
--> statement-breakpoint
create policy payee_requests_read on payee_requests for select using (
  (select app_scope()) = 'system'
  or ((select app_member_id()) is null and exists (select 1 from merchants m where m.id = merchant_id)));
--> statement-breakpoint
create policy payee_requests_write on payee_requests for all
  using ((select app_scope()) = 'system') with check ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on merchant_activations, payee_requests to dahab_app;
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
);
