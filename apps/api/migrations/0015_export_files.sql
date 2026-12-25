CREATE TABLE "export_files" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "export_files_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"user_name" text NOT NULL,
	"region_id" integer,
	"branch_id" integer,
	"name" text NOT NULL,
	"query" jsonb NOT NULL,
	"format" text NOT NULL,
	"title" text NOT NULL,
	"filters" text NOT NULL,
	"state" text NOT NULL,
	"rows" integer,
	"is_counted" boolean NOT NULL,
	"has_phones" boolean NOT NULL,
	"is_notable" boolean DEFAULT false NOT NULL,
	"reason" text,
	"approver_scope" text NOT NULL,
	"asked_at" timestamp with time zone,
	"decided_by" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"answer" text,
	"started_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"stored_as" text,
	"file_name" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_files_other_decides" CHECK ("export_files"."decided_by" <> "export_files"."user_id"),
	CONSTRAINT "export_files_ready" CHECK ("export_files"."state" <> 'ready' or "export_files"."stored_as" is not null)
);
--> statement-breakpoint
CREATE TABLE "issued_documents" (
	"name" text NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issued_documents_name_key_pk" PRIMARY KEY("name","key")
);
--> statement-breakpoint
ALTER TABLE "export_files" ADD CONSTRAINT "export_files_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_files" ADD CONSTRAINT "export_files_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_files" ADD CONSTRAINT "export_files_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_files" ADD CONSTRAINT "export_files_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "export_files_user_idx" ON "export_files" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "export_files_branch_idx" ON "export_files" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "export_files_notable_idx" ON "export_files" USING btree ("id") WHERE "export_files"."is_notable";--> statement-breakpoint
CREATE INDEX "export_files_queue_idx" ON "export_files" USING btree ("id") WHERE "export_files"."state" = 'preparing';--> statement-breakpoint
CREATE INDEX "export_files_asked_idx" ON "export_files" USING btree ("id") WHERE "export_files"."state" = 'asked';--> statement-breakpoint

-- ─── الوصول ───
-- صاحبه يراه، ومديره لأنه يوافق، والمدقق لأنه يراجع. ولا يكتبه إلا الخادم بعد فحص الحد
alter table export_files enable row level security;
--> statement-breakpoint
create policy export_files_read on export_files for select using (
  user_id = (select app_user_id())
  or ((select app_may(array['exports.approve', 'audit.read'])) and (
    (select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id()))
  ))
);
--> statement-breakpoint
create policy export_files_write on export_files for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table issued_documents enable row level security;
--> statement-breakpoint
create policy issued_documents_all on issued_documents for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on export_files to dahab_app;
--> statement-breakpoint
grant select, insert on issued_documents to dahab_app;
