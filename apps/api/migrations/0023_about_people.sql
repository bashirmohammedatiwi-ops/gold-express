ALTER TABLE "charges" ADD COLUMN "is_about_manager" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "about_id" uuid;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "about_name" text;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "is_private" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_about_id_users_id_fk" FOREIGN KEY ("about_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
alter policy tickets_read on tickets using (
  ((select app_sees_all())
    or (branch_id = any ((select app_staff_branches())::integer[]) and not is_private)
    or ((select app_is_staff()) and opened_by = (select app_user_id())))
  -- النظام بلا مستخدم، والشكوى بلا اسم: كلاهما لا يمنع شيئاً
  and coalesce(about_id <> (select app_user_id()), true));
