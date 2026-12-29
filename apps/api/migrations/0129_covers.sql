CREATE TABLE "branch_covers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "branch_covers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"branch_id" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"reason" text NOT NULL,
	"given_by" uuid NOT NULL,
	"given_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"ended_by_name" text,
	"end_reason" text,
	CONSTRAINT "branch_covers_days" CHECK ("branch_covers"."ends_on" >= "branch_covers"."starts_on"),
	CONSTRAINT "branch_covers_other_gives" CHECK ("branch_covers"."given_by" <> "branch_covers"."user_id"),
	CONSTRAINT "branch_covers_ended" CHECK (("branch_covers"."ended_at" is null) = ("branch_covers"."ended_by_name" is null) and ("branch_covers"."ended_at" is null) = ("branch_covers"."end_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_role_roles_key_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_given_by_users_id_fk" FOREIGN KEY ("given_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "branch_covers_user_idx" ON "branch_covers" USING btree ("user_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "branch_covers_branch_idx" ON "branch_covers" USING btree ("branch_id","id" DESC NULLS LAST);--> statement-breakpoint

-- ─── مكتوب باليد: العمود ومفتاحه في أمر واحد، فلا تُقرأ ملايين الأسطر القديمة لتُفحص ───
create function app_cover_id() returns integer language sql stable
  as $$ select nullif(current_setting('app.cover_id', true), '')::integer $$;
--> statement-breakpoint
alter table sessions add column cover_id integer
  constraint sessions_cover_id_branch_covers_id_fk references branch_covers (id);
--> statement-breakpoint
alter table export_files add column cover_id integer
  constraint export_files_cover_id_branch_covers_id_fk references branch_covers (id);
--> statement-breakpoint
alter table export_files alter column cover_id set default app_cover_id();
--> statement-breakpoint
alter table audit_log add column cover_id integer
  constraint audit_log_cover_id_branch_covers_id_fk references branch_covers (id);
--> statement-breakpoint
alter table audit_log alter column cover_id set default app_cover_id();
--> statement-breakpoint
alter table shipment_events add column cover_id integer
  constraint shipment_events_cover_id_branch_covers_id_fk references branch_covers (id);
--> statement-breakpoint
alter table shipment_events alter column cover_id set default app_cover_id();
--> statement-breakpoint

-- من غطى فروعنا الآن أو من قبل: اسمه على ما عمله فيها، ولو كان من فرع آخر
create function app_covering_users() returns uuid[] language sql stable
  security definer set search_path = public
  as $$ select coalesce(array_agg(distinct user_id), '{}') from branch_covers
    where branch_id = any (app_branch_ids()) $$;
--> statement-breakpoint
revoke all on function app_covering_users() from public;
--> statement-breakpoint
grant execute on function app_covering_users() to dahab_app;
--> statement-breakpoint
create policy users_read_covering on users for select using (
  (select app_is_staff()) and id = any ((select app_covering_users())::uuid[])
);
--> statement-breakpoint

-- التغطية يراها صاحبها وفرعها ومن يدير صاحبها، ويعطيها من يدير الموظفين لغيره ومما يستطيع منحه
alter table branch_covers enable row level security;
--> statement-breakpoint
create policy branch_covers_read on branch_covers for select using (
  (select app_sees_all())
  or user_id = (select app_user_id())
  or ((select app_is_staff()) and (
    branch_id = any ((select app_branch_ids())::integer[])
    or exists (select 1 from users u where u.id = user_id)
  ))
);
--> statement-breakpoint
create policy branch_covers_give on branch_covers for insert with check (
  (select app_scope()) = 'system'
  or (given_by = (select app_user_id()) and (select app_cover_id()) is null
    and (select app_can('users.write')) and app_can_grant(role)
    and ((select app_sees_all()) or branch_id = any ((select app_branch_ids())::integer[])))
);
--> statement-breakpoint
create policy branch_covers_end on branch_covers for update using (
  (select app_scope()) = 'system'
  or (user_id <> (select app_user_id()) and (select app_can('users.write')) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or exists (select 1 from users u where u.id = user_id)
  ))
);
--> statement-breakpoint
grant select, insert on branch_covers to dahab_app;
--> statement-breakpoint
-- لا يغيّر أحد من يغطي ولا أين ولا متى. تُنهى، ويُعطى غيرها
grant update (ended_at, ended_by, ended_by_name, end_reason) on branch_covers to dahab_app;
--> statement-breakpoint

-- ما يُفعل في تغطية يُكتب تحتها، ولا يستطيع الكود أن يكتبه بلا ذكرها
alter policy audit_append on audit_log with check (
  (select app_scope()) = 'system'
  or (actor_id = (select app_user_id()) and cover_id is not distinct from (select app_cover_id()) and (
    (select app_sees_all())
    or ((select app_is_staff()) and (
      branch_id = any ((select app_branch_ids())::integer[])
      or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
    ))
  ))
);
