CREATE TABLE "training_database" (
	"is_training" boolean PRIMARY KEY NOT NULL,
	CONSTRAINT "training_database_one_row" CHECK ("training_database"."is_training")
);
--> statement-breakpoint
-- يقرأها السيرفر عند بدايته. ولا يكتبها إلا أمر إعادة نسخة التدريب بحساب المالك
alter table training_database enable row level security;
--> statement-breakpoint
create policy training_database_read on training_database for select using (true);
--> statement-breakpoint
grant select on training_database to dahab_app;
