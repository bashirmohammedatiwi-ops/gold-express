CREATE TABLE "ticket_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ticket_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tickets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"asker" text NOT NULL,
	"asker_name" text NOT NULL,
	"phone" text NOT NULL,
	"topic" text NOT NULL,
	"priority" text NOT NULL,
	"text" text NOT NULL,
	"shipment_id" bigint,
	"merchant_id" integer,
	"branch_id" integer,
	"status" text DEFAULT 'open' NOT NULL,
	"level" smallint DEFAULT 0 NOT NULL,
	"owner_id" uuid,
	"owner_name" text,
	"due_at" timestamp with time zone NOT NULL,
	"replied_at" timestamp with time zone,
	"quiet_since" timestamp with time zone,
	"opened_by" uuid,
	"opened_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"outcome" text,
	"rating" text,
	"reviewed_at" timestamp with time zone,
	"case_id" integer,
	"cause_case_id" integer,
	CONSTRAINT "tickets_request" UNIQUE("request_id"),
	CONSTRAINT "tickets_closed" CHECK (("tickets"."closed_at" is null) = ("tickets"."status" <> 'closed')
        and ("tickets"."closed_at" is null) = ("tickets"."outcome" is null)
        and ("tickets"."rating" is null or "tickets"."outcome" = 'confirmed')),
	CONSTRAINT "tickets_quiet" CHECK (("tickets"."quiet_since" is not null) = ("tickets"."status" in ('waiting', 'solved'))),
	CONSTRAINT "tickets_in_case" CHECK ("tickets"."status" <> 'in_case' or "tickets"."case_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "urgent_words" (
	"word" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_cause_case_id_cases_id_fk" FOREIGN KEY ("cause_case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_events_ticket_idx" ON "ticket_events" USING btree ("ticket_id","id");--> statement-breakpoint
CREATE INDEX "ticket_events_actor_idx" ON "ticket_events" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "tickets_branch_idx" ON "tickets" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "tickets_due_idx" ON "tickets" USING btree ("due_at","id") WHERE "tickets"."status" = 'open';--> statement-breakpoint
CREATE INDEX "tickets_live_idx" ON "tickets" USING btree ("status","branch_id") WHERE "tickets"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "tickets_owner_idx" ON "tickets" USING btree ("owner_id","due_at") WHERE "tickets"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "tickets_closed_idx" ON "tickets" USING btree ("closed_at") WHERE "tickets"."closed_at" is not null;--> statement-breakpoint
CREATE INDEX "tickets_bad_idx" ON "tickets" USING btree ("branch_id","id") WHERE "tickets"."rating" = 'bad' and "tickets"."reviewed_at" is null;--> statement-breakpoint
CREATE INDEX "tickets_repeat_idx" ON "tickets" USING btree ("branch_id","topic","created_at") WHERE "tickets"."cause_case_id" is null;--> statement-breakpoint
CREATE INDEX "tickets_cause_idx" ON "tickets" USING btree ("cause_case_id") WHERE "tickets"."cause_case_id" is not null;--> statement-breakpoint
CREATE INDEX "tickets_shipment_idx" ON "tickets" USING btree ("shipment_id") WHERE "tickets"."shipment_id" is not null;--> statement-breakpoint
CREATE INDEX "tickets_case_idx" ON "tickets" USING btree ("case_id") WHERE "tickets"."case_id" is not null;--> statement-breakpoint

-- ─── من يرى التذاكر ───
-- فرعها، ومن سجل مكالمتها ولو كانت لفرع آخر. كل كتابة من الخدمة بعد فحوصها
alter table tickets enable row level security;
--> statement-breakpoint
create policy tickets_read on tickets for select using (
  app_in_branch(branch_id) or ((select app_is_staff()) and opened_by = (select app_user_id()))
);
--> statement-breakpoint
create policy tickets_open on tickets for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy tickets_change on tickets for update using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table ticket_events enable row level security;
--> statement-breakpoint
create policy ticket_events_read on ticket_events for select
  using (exists (select 1 from tickets t where t.id = ticket_id));
--> statement-breakpoint
create policy ticket_events_add on ticket_events for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger ticket_events_no_change before update or delete on ticket_events
  for each statement execute function is_append_only();
--> statement-breakpoint
grant select, insert, update on tickets to dahab_app;
--> statement-breakpoint
grant select, insert on ticket_events to dahab_app;
--> statement-breakpoint

-- ─── كلمات الطوارئ: يقرؤها من يسجل تذكرة، وتحددها الإدارة ───
alter table urgent_words enable row level security;
--> statement-breakpoint
create policy urgent_words_read on urgent_words for select using ((select app_is_staff()) or (select app_scope()) = 'system');
--> statement-breakpoint
create policy urgent_words_add on urgent_words for insert
  with check ((select app_can_for_company('work_rules.write')));
--> statement-breakpoint
create policy urgent_words_remove on urgent_words for delete
  using ((select app_can_for_company('work_rules.write')));
--> statement-breakpoint
grant select, insert, delete on urgent_words to dahab_app;
--> statement-breakpoint
insert into urgent_words (word) values
  ('تهديد'), ('سلاح'), ('حادث'), ('سرقة'), ('حريق'), ('ابتزاز');
