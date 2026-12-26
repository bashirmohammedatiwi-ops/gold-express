CREATE TABLE "unplaced_results" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unplaced_results_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"courier_id" uuid NOT NULL,
	"branch_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"result" text NOT NULL,
	"collected" bigint,
	"note" text,
	"happened_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"message" text NOT NULL,
	"settled_at" timestamp with time zone,
	"settled_by" uuid,
	"settled_by_name" text,
	"settled_note" text,
	CONSTRAINT "unplaced_results_request" UNIQUE("request_id"),
	CONSTRAINT "unplaced_results_settled" CHECK (("unplaced_results"."settled_at" is null) = ("unplaced_results"."settled_note" is null))
);
--> statement-breakpoint
ALTER TABLE "unplaced_results" ADD CONSTRAINT "unplaced_results_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unplaced_results" ADD CONSTRAINT "unplaced_results_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unplaced_results" ADD CONSTRAINT "unplaced_results_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unplaced_results" ADD CONSTRAINT "unplaced_results_settled_by_users_id_fk" FOREIGN KEY ("settled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "unplaced_results_shipment_idx" ON "unplaced_results" USING btree ("shipment_id");--> statement-breakpoint
CREATE INDEX "unplaced_results_open_idx" ON "unplaced_results" USING btree ("courier_id") WHERE "unplaced_results"."settled_at" is null;
--> statement-breakpoint
-- ─── يراها صاحبها وفرعه. يحفظها هو باسمه، ويحسمها المشرف ───
alter table unplaced_results enable row level security;
--> statement-breakpoint
create policy unplaced_results_read on unplaced_results for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy unplaced_results_add on unplaced_results for insert with check (
  app_in_branch(branch_id) and courier_id = (select app_user_id())
);
--> statement-breakpoint
create policy unplaced_results_settle on unplaced_results for update using (
  app_in_branch(branch_id) and (select app_may(array['couriers.supervise']))
  and courier_id <> (select app_user_id())
);
--> statement-breakpoint
-- ما سجله المندوب لا يتغير. يُكتب عليه كيف حُسم فقط
grant select, insert on unplaced_results to dahab_app;
--> statement-breakpoint
grant update (settled_at, settled_by, settled_by_name, settled_note) on unplaced_results to dahab_app;
