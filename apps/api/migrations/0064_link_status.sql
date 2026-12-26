CREATE TABLE "link_minutes" (
	"at" timestamp with time zone PRIMARY KEY NOT NULL,
	"requests" integer NOT NULL,
	"failed" integer NOT NULL,
	"slow" integer NOT NULL,
	"is_late" boolean NOT NULL
);
--> statement-breakpoint
alter table link_minutes enable row level security;
--> statement-breakpoint
create policy link_minutes_system on link_minutes for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update, delete on link_minutes to dahab_app;
