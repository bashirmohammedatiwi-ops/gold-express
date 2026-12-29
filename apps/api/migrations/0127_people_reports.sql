CREATE TABLE "pickup_misses" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pickup_misses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"pickup_id" integer NOT NULL,
	"courier_id" uuid NOT NULL,
	"branch_id" integer NOT NULL,
	"reason" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "replied_by" uuid;--> statement-breakpoint
ALTER TABLE "pickup_misses" ADD CONSTRAINT "pickup_misses_pickup_id_pickups_id_fk" FOREIGN KEY ("pickup_id") REFERENCES "public"."pickups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_misses" ADD CONSTRAINT "pickup_misses_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_misses" ADD CONSTRAINT "pickup_misses_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pickup_misses_at_idx" ON "pickup_misses" USING btree ("at","branch_id");--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_replied_by_users_id_fk" FOREIGN KEY ("replied_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follow_up_calls_at_idx" ON "follow_up_calls" USING btree ("created_at","branch_id","actor_id","result","shipment_id");--> statement-breakpoint
CREATE INDEX "pickups_day_idx" ON "pickups" USING btree ("day","branch_id");--> statement-breakpoint
CREATE INDEX "tickets_created_idx" ON "tickets" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tickets_replied_idx" ON "tickets" USING btree ("replied_at") WHERE "tickets"."replied_at" is not null;
--> statement-breakpoint

--- ─── زيارات الاستلام التي لم تنجح ───
-- الطلب يعود إلى الفرع بلا مندوب، فنكتب من ذهب إليه قبل أن يُمسح منه
create function note_pickup_miss() returns trigger language plpgsql security definer
  set search_path = public as $$
begin
  insert into pickup_misses (pickup_id, courier_id, branch_id, reason, at)
  values (new.id, old.courier_id, new.branch_id, new.missed, new.missed_at);
  return null;
end $$;
--> statement-breakpoint
create trigger pickups_note_miss after update of missed_at on pickups for each row
  when (new.missed_at is distinct from old.missed_at and new.missed is not null
    and old.courier_id is not null)
  execute function note_pickup_miss();
--> statement-breakpoint
alter table pickup_misses enable row level security;
--> statement-breakpoint
create policy pickup_misses_read on pickup_misses for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[]));
--> statement-breakpoint
create policy pickup_misses_write on pickup_misses for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select on pickup_misses to dahab_app;
--> statement-breakpoint
-- كما في 0126: شروط القراءة لا تقرأ إلا إعدادات الاتصال والفروع
alter function app_staff_branches() parallel safe;
--> statement-breakpoint

--- ─── من كتب أول رد على التذكرة ───
create function note_first_answer() returns trigger language plpgsql as $$
begin
  new.replied_by := app_user_id();
  return new;
end $$;
--> statement-breakpoint
create trigger tickets_note_first_answer before update of replied_at on tickets for each row
  when (old.replied_at is null and new.replied_at is not null)
  execute function note_first_answer();
--> statement-breakpoint
-- ما رُدّ عليه قبل اليوم، من سجل التذكرة
update tickets t set replied_by = (
  select e.actor_id from ticket_events e where e.ticket_id = t.id and e.actor_id is not null
    and e.kind in ('reply', 'ask', 'solve', 'to_follow_up', 'to_case') order by e.id limit 1)
where t.replied_at is not null;
