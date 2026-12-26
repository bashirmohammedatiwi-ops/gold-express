CREATE TABLE "shipment_upload_rows" (
	"upload_id" integer NOT NULL,
	"line" integer NOT NULL,
	"cells" jsonb NOT NULL,
	"fields" jsonb,
	"problem" text,
	"doubt" text,
	"number" text,
	CONSTRAINT "shipment_upload_rows_upload_id_line_pk" PRIMARY KEY("upload_id","line")
);
--> statement-breakpoint
CREATE TABLE "shipment_uploads" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipment_uploads_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"store_id" integer,
	"name" text NOT NULL,
	"headers" jsonb NOT NULL,
	"columns" jsonb NOT NULL,
	"in_thousands" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipment_upload_rows" ADD CONSTRAINT "shipment_upload_rows_upload_id_shipment_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."shipment_uploads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_uploads" ADD CONSTRAINT "shipment_uploads_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipment_uploads_merchant_idx" ON "shipment_uploads" USING btree ("merchant_id","created_at");--> statement-breakpoint
CREATE INDEX "shipment_uploads_age_idx" ON "shipment_uploads" USING btree ("created_at");--> statement-breakpoint

-- ─── ملف الشحنات: يراه من رفعه وصاحب الحساب. وسطره لمن يرى ملفه ───
alter table shipment_uploads enable row level security;
--> statement-breakpoint
create policy shipment_uploads_system on shipment_uploads for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy shipment_uploads_own on shipment_uploads for all using (
  merchant_id = (select app_merchant_id())
  and (member_id = (select app_member_id()) or (select app_member_is_owner()))
);
--> statement-breakpoint
grant select, insert, update, delete on shipment_uploads to dahab_app;
--> statement-breakpoint
alter table shipment_upload_rows enable row level security;
--> statement-breakpoint
create policy shipment_upload_rows_system on shipment_upload_rows for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy shipment_upload_rows_own on shipment_upload_rows for all using (
  exists (select 1 from shipment_uploads u where u.id = upload_id)
);
--> statement-breakpoint
grant select, insert, update on shipment_upload_rows to dahab_app;
