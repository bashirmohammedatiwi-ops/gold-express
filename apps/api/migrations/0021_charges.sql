CREATE TABLE "charge_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "charge_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"charge_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"amount" bigint,
	"paper" text,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "charges" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "charges_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"case_id" integer NOT NULL,
	"compensation_id" integer,
	"user_id" uuid NOT NULL,
	"user_name" text NOT NULL,
	"branch_id" integer,
	"is_private" boolean NOT NULL,
	"ground" text NOT NULL,
	"reason" text NOT NULL,
	"stage" text DEFAULT 'reply' NOT NULL,
	"value" bigint NOT NULL,
	"amount" bigint,
	"monthly_wage" bigint,
	"instalment" bigint,
	"relieved" bigint DEFAULT 0 NOT NULL,
	"paid" bigint DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone,
	"decide_by" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_by" uuid NOT NULL,
	"opened_by_name" text NOT NULL,
	"decided_by" uuid,
	"decided_by_name" text,
	"reviewed_by" uuid,
	"owed_at" timestamp with time zone,
	CONSTRAINT "charges_amount" CHECK ("charges"."amount" <= "charges"."value" and "charges"."relieved" between 0 and coalesce("charges"."amount", 0)
        and "charges"."paid" between 0 and coalesce("charges"."amount", 0)),
	CONSTRAINT "charges_owed" CHECK (("charges"."stage" in ('instalments', 'refund', 'settled')) = ("charges"."owed_at" is not null)
        and ("charges"."owed_at" is null or ("charges"."amount" is not null and "charges"."instalment" is not null)))
);
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "late_cash" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "charge_events" ADD CONSTRAINT "charge_events_charge_id_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."charges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge_events" ADD CONSTRAINT "charge_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_compensation_id_compensations_id_fk" FOREIGN KEY ("compensation_id") REFERENCES "public"."compensations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "charge_events_charge_idx" ON "charge_events" USING btree ("charge_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "charges_case" ON "charges" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "charges_user_idx" ON "charges" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "charges_stage_idx" ON "charges" USING btree ("stage","id");--> statement-breakpoint
CREATE INDEX "charges_branch_idx" ON "charges" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "charges_due_idx" ON "charges" USING btree ("due_at") WHERE "charges"."stage" in ('reply', 'objection');--> statement-breakpoint

-- ─── من يرى التحميل: صاحبه، ومن يقرر فيه أو يستلم ماله في فرعه ───
alter table charges enable row level security;
--> statement-breakpoint
create policy charges_read on charges for select using (
  (select app_scope()) = 'system'
  or user_id = (select app_user_id())
  or ((select app_may(array['differences.decide', 'cash.receive', 'money.read']))
    and ((select app_sees_all()) or (app_in_branch(branch_id) and not is_private)))
);
--> statement-breakpoint
create policy charges_add on charges for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy charges_change on charges for update using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on charges to dahab_app;
--> statement-breakpoint
alter table charge_events enable row level security;
--> statement-breakpoint
create policy charge_events_read on charge_events for select
  using (exists (select 1 from charges c where c.id = charge_id));
--> statement-breakpoint
create policy charge_events_add on charge_events for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger charge_events_no_change before update or delete on charge_events
  for each row execute function is_append_only();
--> statement-breakpoint
grant select, insert on charge_events to dahab_app;
