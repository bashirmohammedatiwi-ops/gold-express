CREATE TABLE "follow_up_calls" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "follow_up_calls_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"follow_up_id" bigint,
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"party" text NOT NULL,
	"result" text NOT NULL,
	"date" date,
	"note" text,
	"actor_id" uuid NOT NULL,
	"actor_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "follow_ups" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "follow_ups_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"shipment_id" bigint NOT NULL,
	"branch_id" integer NOT NULL,
	"kind" text NOT NULL,
	"rank" smallint NOT NULL,
	"party" text DEFAULT 'customer' NOT NULL,
	"merchant_decides" boolean DEFAULT false NOT NULL,
	"unanswered" smallint DEFAULT 0 NOT NULL,
	"unanswered_at" timestamp with time zone,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"holder_id" uuid,
	"holder_name" text,
	"held_until" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"outcome" text,
	CONSTRAINT "follow_ups_closed" CHECK (("follow_ups"."closed_at" is null) = ("follow_ups"."outcome" is null)
        and ("follow_ups"."closed_at" is null or "follow_ups"."holder_id" is null)),
	CONSTRAINT "follow_ups_held" CHECK (("follow_ups"."holder_id" is null) = ("follow_ups"."held_until" is null)
        and ("follow_ups"."holder_id" is null) = ("follow_ups"."holder_name" is null))
);
--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_follow_up_id_follow_ups_id_fk" FOREIGN KEY ("follow_up_id") REFERENCES "public"."follow_ups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_holder_id_users_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follow_up_calls_shipment_idx" ON "follow_up_calls" USING btree ("shipment_id","id");--> statement-breakpoint
CREATE INDEX "follow_up_calls_branch_idx" ON "follow_up_calls" USING btree ("branch_id","created_at");--> statement-breakpoint
CREATE INDEX "follow_up_calls_promise_idx" ON "follow_up_calls" USING btree ("branch_id","date") WHERE "follow_up_calls"."date" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "follow_ups_one_open" ON "follow_ups" USING btree ("shipment_id") WHERE "follow_ups"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "follow_ups_shipment_idx" ON "follow_ups" USING btree ("shipment_id","created_at");--> statement-breakpoint
CREATE INDEX "follow_ups_branch_queue_idx" ON "follow_ups" USING btree ("branch_id","rank","next_at","id") WHERE "follow_ups"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "follow_ups_queue_idx" ON "follow_ups" USING btree ("rank","next_at","id") WHERE "follow_ups"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "follow_ups_holder_idx" ON "follow_ups" USING btree ("holder_id") WHERE "follow_ups"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "follow_ups_closed_idx" ON "follow_ups" USING btree ("branch_id","closed_at");--> statement-breakpoint

-- ─── من يرى المتابعة ويأخذ مهامها ───
-- المهمة تفتحها الشحنة وتغلقها بصلاحية النظام، والموظف يحجزها لنفسه فقط
alter table follow_ups enable row level security;
--> statement-breakpoint
create policy follow_ups_read on follow_ups for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy follow_ups_open on follow_ups for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy follow_ups_take on follow_ups for update
  using ((select app_may(array['shipments.follow_up'])) and app_in_branch(branch_id));
--> statement-breakpoint
create function guard_follow_up_hold() returns trigger language plpgsql as $$
declare
  hold constant text[] := array['holder_id', 'holder_name', 'held_until'];
begin
  if app_scope() is null or app_scope() = 'system' then return new; end if;
  if to_jsonb(old) - hold is distinct from to_jsonb(new) - hold
    or new.holder_id <> app_user_id() then
    raise exception 'follow-up % can only be taken or released', old.id;
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger follow_ups_guard_hold before update on follow_ups
  for each row execute function guard_follow_up_hold();
--> statement-breakpoint
alter table follow_up_calls enable row level security;
--> statement-breakpoint
create policy follow_up_calls_read on follow_up_calls for select using (app_in_branch(branch_id));
--> statement-breakpoint
create policy follow_up_calls_add on follow_up_calls for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create trigger follow_up_calls_no_change before update or delete on follow_up_calls
  for each statement execute function is_append_only();
--> statement-breakpoint
grant select, insert, update on follow_ups to dahab_app;
--> statement-breakpoint
grant select, insert on follow_up_calls to dahab_app;
