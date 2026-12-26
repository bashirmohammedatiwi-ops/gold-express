CREATE TABLE "photo_links" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "photo_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"photo_id" integer NOT NULL,
	"ticket_id" integer,
	"case_id" integer,
	CONSTRAINT "photo_links_ticket" UNIQUE("ticket_id","photo_id"),
	CONSTRAINT "photo_links_case" UNIQUE("case_id","photo_id"),
	CONSTRAINT "photo_links_one" CHECK (num_nonnulls("photo_links"."ticket_id", "photo_links"."case_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "photos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"stored_as" text NOT NULL,
	"small_as" text NOT NULL,
	"hash" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" smallint NOT NULL,
	"height" smallint NOT NULL,
	"taken_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "photo_links" ADD CONSTRAINT "photo_links_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_links" ADD CONSTRAINT "photo_links_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_links" ADD CONSTRAINT "photo_links_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photo_links_photo_idx" ON "photo_links" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "photos_member_idx" ON "photos" USING btree ("member_id","created_at");--> statement-breakpoint
CREATE INDEX "photos_kept_idx" ON "photos" USING btree ("created_at") WHERE "photos"."removed_at" is null;
--> statement-breakpoint
alter table photos enable row level security;
--> statement-breakpoint
alter table photo_links enable row level security;
--> statement-breakpoint
-- الصورة لمن يرى ما رُبطت به: سياستا التذاكر والقضايا تعملان داخل هذا الشرط
create policy photo_links_read on photo_links for select using (
  exists (select 1 from tickets t where t.id = ticket_id)
  or exists (select 1 from cases c where c.id = case_id)
);
--> statement-breakpoint
create policy photo_links_add on photo_links for insert with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
);
--> statement-breakpoint
create policy photos_add_own on photos for insert with check (
  member_id = (select app_member_id()) and merchant_id = (select app_merchant_id())
);
--> statement-breakpoint
-- مهمة الحذف بعد انتهاء المدة وحدها
create policy photos_remove on photos for update using ((select app_scope()) = 'system');
--> statement-breakpoint
-- لا أحد يحذف دليلاً، ولا يغير منه شيئاً غير وقت حذف ملفه
grant select, insert on photos, photo_links to dahab_app;
--> statement-breakpoint
grant update (removed_at) on photos to dahab_app;
