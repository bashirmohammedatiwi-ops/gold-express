CREATE TABLE "merchant_blank_labels" (
	"number" text PRIMARY KEY NOT NULL,
	"batch" uuid NOT NULL,
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"issued_by" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "merchant_blank_labels" ADD CONSTRAINT "merchant_blank_labels_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_blank_labels" ADD CONSTRAINT "blank_label_issuer" FOREIGN KEY ("issued_by","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_blank_labels" ADD CONSTRAINT "blank_label_store" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blank_label_batch" ON "merchant_blank_labels" USING btree ("issued_by","batch");
--> statement-breakpoint
-- الدفتر يخص التاجر وموقع التجهيز، لا كل من يعرف رقم الملصق.
alter table merchant_blank_labels enable row level security;
--> statement-breakpoint
create policy blank_labels_read on merchant_blank_labels for select using (
  (select app_scope()) = 'system' or ((select app_member_creates()) and app_preset_scope(merchant_id, store_id))
);
--> statement-breakpoint
create policy blank_labels_issue on merchant_blank_labels for insert with check (
  (select app_manages_channels()) and issued_by = (select app_member_id())
  and used_at is null and app_preset_scope(merchant_id, store_id)
);
--> statement-breakpoint
create policy blank_labels_use on merchant_blank_labels for update using (
  used_at is null and (select app_member_creates()) and app_preset_scope(merchant_id, store_id)
) with check (used_at is not null and app_preset_scope(merchant_id, store_id));
--> statement-breakpoint
grant select, insert, update(used_at) on merchant_blank_labels to dahab_app;
