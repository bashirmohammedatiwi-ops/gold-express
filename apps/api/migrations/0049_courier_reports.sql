CREATE TABLE "courier_reports" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "courier_reports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"courier_id" uuid NOT NULL,
	"courier_name" text NOT NULL,
	"branch_id" integer NOT NULL,
	"case_id" integer,
	"number" text,
	"amount" bigint,
	"place" text,
	"lat" double precision,
	"lng" double precision,
	"happened_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text,
	"answered_at" timestamp with time zone,
	"answered_by" uuid,
	"answered_by_name" text,
	CONSTRAINT "courier_reports_answer" CHECK (("courier_reports"."answer" is null) = ("courier_reports"."answered_at" is null)),
	CONSTRAINT "courier_reports_location" CHECK (("courier_reports"."lat" is null) = ("courier_reports"."lng" is null))
);
--> statement-breakpoint
ALTER TABLE "courier_reports" ADD CONSTRAINT "courier_reports_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_reports" ADD CONSTRAINT "courier_reports_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_reports" ADD CONSTRAINT "courier_reports_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_reports" ADD CONSTRAINT "courier_reports_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "courier_reports_request" ON "courier_reports" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "courier_reports_courier_idx" ON "courier_reports" USING btree ("courier_id","id");--> statement-breakpoint
CREATE INDEX "courier_reports_case_idx" ON "courier_reports" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "courier_reports_waiting_idx" ON "courier_reports" USING btree ("branch_id") WHERE "courier_reports"."answered_at" is null;--> statement-breakpoint
-- ─── يراه صاحبه ومن يرد عليه في فرعه. ما كتبه لا يتغير، ويُضاف إليه الموقع والرد فقط ───
alter table courier_reports enable row level security;
--> statement-breakpoint
create policy courier_reports_read on courier_reports for select using (
  (select app_scope()) = 'system'
  or courier_id = (select app_user_id())
  or (app_in_branch(branch_id) and (select app_may(array['couriers.supervise', 'cases.decide'])))
);
--> statement-breakpoint
create policy courier_reports_add on courier_reports for insert with check (
  courier_id = (select app_user_id()) and app_in_branch(branch_id)
);
--> statement-breakpoint
create policy courier_reports_answer on courier_reports for update using (
  (select app_scope()) = 'system'
  or (
    app_in_branch(branch_id) and (select app_may(array['couriers.supervise', 'cases.decide']))
    and courier_id <> (select app_user_id())
  )
);
--> statement-breakpoint
grant select, insert on courier_reports to dahab_app;
--> statement-breakpoint
grant update (lat, lng, answer, answered_at, answered_by, answered_by_name) on courier_reports to dahab_app;
