CREATE TABLE "api_requests" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "api_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"status" integer NOT NULL,
	"code" text,
	"note" text,
	"ms" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchant_area_names" (
	"merchant_id" integer NOT NULL,
	"governorate" text NOT NULL,
	"written" text NOT NULL,
	"area_id" integer NOT NULL,
	CONSTRAINT "merchant_area_names_merchant_id_governorate_written_pk" PRIMARY KEY("merchant_id","governorate","written")
);
--> statement-breakpoint
DROP INDEX "shipments_merchant_reference";--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD COLUMN "counted_day" date;--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD COLUMN "created_that_day" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD COLUMN "trusted_day" date;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "area_text" text;--> statement-breakpoint
ALTER TABLE "api_requests" ADD CONSTRAINT "api_requests_key_id_merchant_keys_member_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."merchant_keys"("member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_area_names" ADD CONSTRAINT "merchant_area_names_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_area_names" ADD CONSTRAINT "merchant_area_names_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_requests_key_idx" ON "api_requests" USING btree ("key_id","id");--> statement-breakpoint
CREATE INDEX "api_requests_at_idx" ON "api_requests" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_merchant_reference" ON "shipments" USING btree ("merchant_id",coalesce("store_id", 0),"reference");--> statement-breakpoint

-- ─── واجهة الربط: يكتب النظام، ويقرأ صاحب الحساب سجل مفاتيحه ───
alter table api_requests enable row level security;
--> statement-breakpoint
create policy api_requests_system on api_requests for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy api_requests_read on api_requests for select using (
  (select app_member_is_owner())
  and exists (select 1 from merchant_keys k where k.member_id = key_id)
);
--> statement-breakpoint
grant select, insert, delete on api_requests to dahab_app;
--> statement-breakpoint
alter table merchant_area_names enable row level security;
--> statement-breakpoint
create policy merchant_area_names_system on merchant_area_names for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy merchant_area_names_read on merchant_area_names for select
  using (merchant_id = (select app_merchant_id()));
--> statement-breakpoint
grant select, insert, update on merchant_area_names to dahab_app;
