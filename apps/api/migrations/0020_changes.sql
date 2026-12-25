CREATE TABLE "shipment_changes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipment_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"shipment_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"asker" text NOT NULL,
	"before" text,
	"after" text,
	"reason" text,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"asked_by" uuid NOT NULL,
	"asked_by_name" text NOT NULL,
	"place" text NOT NULL,
	"branch_id" integer NOT NULL,
	"holder_id" uuid,
	"due_at" timestamp with time zone,
	"late_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"answered_by" uuid,
	"answered_by_name" text,
	"trouble" text,
	"answer_note" text,
	CONSTRAINT "shipment_changes_request" UNIQUE("request_id"),
	CONSTRAINT "shipment_changes_trouble" CHECK ("shipment_changes"."status" <> 'stuck' or "shipment_changes"."trouble" is not null)
);
--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_holder_id_users_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipment_changes_shipment_idx" ON "shipment_changes" USING btree ("shipment_id","id");--> statement-breakpoint
CREATE INDEX "shipment_changes_branch_idx" ON "shipment_changes" USING btree ("branch_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "shipment_changes_open" ON "shipment_changes" USING btree ("shipment_id","kind") WHERE "shipment_changes"."status" in ('waiting', 'stuck');--> statement-breakpoint
CREATE INDEX "shipment_changes_live_idx" ON "shipment_changes" USING btree ("status","branch_id","id") WHERE "shipment_changes"."status" in ('waiting', 'stuck');--> statement-breakpoint
CREATE INDEX "shipment_changes_due_idx" ON "shipment_changes" USING btree ("due_at") WHERE "shipment_changes"."status" = 'waiting' and "shipment_changes"."late_at" is null;--> statement-breakpoint

-- ─── من يرى التغييرات: من يرى شحنتها. كل كتابة من الخدمة بعد فحوصها ───
alter table shipment_changes enable row level security;
--> statement-breakpoint
create policy shipment_changes_read on shipment_changes for select using (
  (select app_scope()) = 'system' or exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy shipment_changes_add on shipment_changes for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy shipment_changes_change on shipment_changes for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on shipment_changes to dahab_app;
