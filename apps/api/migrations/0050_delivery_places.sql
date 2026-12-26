CREATE TABLE "delivery_places" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"courier_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"phone" text NOT NULL,
	"area_id" integer,
	"lat" double precision,
	"lng" double precision,
	"meters" integer,
	"has_code" boolean NOT NULL,
	CONSTRAINT "delivery_places_both" CHECK (("delivery_places"."lat" is null) = ("delivery_places"."lng" is null)),
	CONSTRAINT "delivery_places_meters" CHECK ("delivery_places"."meters" is null or "delivery_places"."lat" is not null)
);
--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "proof_photo" uuid;--> statement-breakpoint
ALTER TABLE "delivery_places" ADD CONSTRAINT "delivery_places_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_places" ADD CONSTRAINT "delivery_places_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_places" ADD CONSTRAINT "delivery_places_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_places_known_idx" ON "delivery_places" USING btree ("phone","area_id","at") WHERE "delivery_places"."has_code" and "delivery_places"."lat" is not null;--> statement-breakpoint
CREATE INDEX "delivery_places_courier_idx" ON "delivery_places" USING btree ("courier_id","at");--> statement-breakpoint
-- ─── بيوت الزبائن: لا يقرؤها أحد مباشرة. السيرفر يقرأ منها ما يخص الشحنة التي يراها ───
alter table delivery_places enable row level security;
--> statement-breakpoint
create policy delivery_places_system on delivery_places using ((select app_scope()) = 'system')
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on delivery_places to dahab_app;
