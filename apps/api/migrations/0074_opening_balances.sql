CREATE TABLE "opening_moves" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opening_moves_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opening_id" integer,
	"branch_id" integer,
	"from_branch_id" integer,
	"merchant_id" integer,
	"case_id" integer,
	"amount" bigint NOT NULL,
	"change" bigint DEFAULT 0 NOT NULL,
	"old_number" text,
	"reason" text NOT NULL,
	"paper" text,
	"details" jsonb,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"branch_by" uuid,
	"branch_by_name" text,
	"office_by" uuid,
	"office_by_name" text,
	"merchant_at" timestamp with time zone,
	"merchant_by_name" text,
	"needs_merchant" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"shipment_id" bigint,
	"refused_by_name" text,
	"refuse_reason" text,
	CONSTRAINT "opening_moves_request" UNIQUE("request_id"),
	CONSTRAINT "opening_moves_steps" CHECK (("opening_moves"."status" = 'done') = ("opening_moves"."done_at" is not null)
        and ("opening_moves"."status" = 'refused') = ("opening_moves"."refuse_reason" is not null)
        and ("opening_moves"."change" = 0 or "opening_moves"."status" = 'done')
        and "opening_moves"."prepared_by" is distinct from "opening_moves"."branch_by"
        and ("opening_moves"."kind" in ('objection', 'case') or "opening_moves"."prepared_by" is distinct from "opening_moves"."office_by"))
);
--> statement-breakpoint
CREATE TABLE "opening_objections" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opening_objections_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"opening_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"case_id" integer NOT NULL,
	"due_id" bigint,
	"label" text NOT NULL,
	"written" bigint,
	"said" bigint NOT NULL,
	"note" text NOT NULL,
	"accepted" bigint,
	"is_unproven" boolean DEFAULT false NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "opening_objections_decided" CHECK (("opening_objections"."accepted" is null) = ("opening_objections"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "opening_statements" (
	"opening_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"balance" bigint NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_by_name" text,
	"confirm_note" text,
	"answer" text,
	"answered_at" timestamp with time zone,
	"answered_by_name" text,
	"paper" text,
	CONSTRAINT "opening_statements_opening_id_merchant_id_pk" PRIMARY KEY("opening_id","merchant_id"),
	CONSTRAINT "opening_statements_answer" CHECK (("opening_statements"."answer" is null) = ("opening_statements"."answered_at" is null))
);
--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_from_branch_id_branches_id_fk" FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_branch_by_users_id_fk" FOREIGN KEY ("branch_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_office_by_users_id_fk" FOREIGN KEY ("office_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_objections" ADD CONSTRAINT "opening_objections_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_objections" ADD CONSTRAINT "opening_objections_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_objections" ADD CONSTRAINT "opening_objections_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_objections" ADD CONSTRAINT "opening_objections_due_id_merchant_dues_id_fk" FOREIGN KEY ("due_id") REFERENCES "public"."merchant_dues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opening_moves_branch_idx" ON "opening_moves" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "opening_moves_merchant_idx" ON "opening_moves" USING btree ("merchant_id");--> statement-breakpoint
CREATE INDEX "opening_moves_opening_idx" ON "opening_moves" USING btree ("opening_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opening_moves_old_number" ON "opening_moves" USING btree ("old_number") WHERE "opening_moves"."kind" = 'shipment' and "opening_moves"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "opening_objections_merchant_idx" ON "opening_objections" USING btree ("merchant_id");--> statement-breakpoint
CREATE INDEX "opening_objections_case_idx" ON "opening_objections" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opening_objections_due" ON "opening_objections" USING btree ("due_id") WHERE "opening_objections"."due_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "opening_objections_label" ON "opening_objections" USING btree ("opening_id","merchant_id","label") WHERE "opening_objections"."due_id" is null;--> statement-breakpoint
CREATE INDEX "opening_statements_merchant_idx" ON "opening_statements" USING btree ("merchant_id");
--> statement-breakpoint
-- يقرؤها موظفو الفرع والإدارة. والتاجر يقرأ كشفه من خدمته، فلا سياسة له هنا
do $$
declare t text;
begin
  foreach t in array array['opening_statements', 'opening_objections'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (
      exists (select 1 from openings o where o.id = opening_id))', t || '_read', t);
    execute format('create policy %I on %I for all using ((select app_scope()) = ''system'')',
      t || '_write', t);
  end loop;
end $$;
--> statement-breakpoint
alter table opening_moves enable row level security;
--> statement-breakpoint
create policy opening_moves_read on opening_moves for select using (
  (select app_sees_all())
  or ((select app_is_staff()) and branch_id = any ((select app_branch_ids())::integer[]))
);
--> statement-breakpoint
create policy opening_moves_write on opening_moves for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on opening_statements, opening_objections, opening_moves to dahab_app;
