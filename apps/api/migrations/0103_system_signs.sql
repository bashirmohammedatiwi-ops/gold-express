CREATE TABLE "system_signs" (
	"key" text PRIMARY KEY NOT NULL,
	"ok_at" timestamp with time zone,
	"failing_since" timestamp with time zone
);
--> statement-breakpoint
alter table system_signs enable row level security;
--> statement-breakpoint
create policy system_signs_system on system_signs for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on system_signs to dahab_app;
