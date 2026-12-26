CREATE TABLE "late_shipments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "late_shipments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"merchant_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"fields" jsonb,
	"written_at" timestamp with time zone NOT NULL,
	"arrived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "late_shipments_decided_once" CHECK (("late_shipments"."decision" is null) = ("late_shipments"."decided_at" is null) and ("late_shipments"."decision" is null) = ("late_shipments"."fields" is not null))
);
--> statement-breakpoint
ALTER TABLE "late_shipments" ADD CONSTRAINT "late_shipments_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "late_shipments_request" ON "late_shipments" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "late_shipments_waiting_idx" ON "late_shipments" USING btree ("merchant_id","member_id") WHERE "late_shipments"."decision" is null;--> statement-breakpoint

-- ─── شحنة كتبها من خرج من عمله: يستقبلها النظام، ولا يراها ويقرر فيها إلا صاحب الحساب ───
alter table late_shipments enable row level security;
--> statement-breakpoint
create policy late_shipments_system on late_shipments using ((select app_scope()) = 'system')
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy late_shipments_read on late_shipments for select using (
  merchant_id = (select app_merchant_id()) and (select app_member_is_owner())
);
--> statement-breakpoint
create policy late_shipments_decide on late_shipments for update using (
  merchant_id = (select app_merchant_id()) and (select app_member_is_owner()) and decision is null
) with check (merchant_id = (select app_merchant_id()) and decision is not null);
--> statement-breakpoint
grant select, insert, update on late_shipments to dahab_app;
