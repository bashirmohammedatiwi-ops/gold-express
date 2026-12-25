CREATE TABLE "account_checkpoints" (
	"account_id" integer PRIMARY KEY NOT NULL,
	"balance" bigint NOT NULL,
	"last_entry_id" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_checks" (
	"day" date PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"failures" integer NOT NULL,
	"results" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "cases_subject";--> statement-breakpoint
ALTER TABLE "account_checkpoints" ADD CONSTRAINT "account_checkpoints_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_subject" CHECK (num_nonnulls("cases"."shipment_id", "cases"."closing_id", "cases"."transfer_id", "cases"."box_check_id")
          = (case when "cases"."kind" = 'courier_absent' then 0 else 1 end)
        and ("cases"."kind" <> 'missing' or "cases"."shipment_id" is not null)
        and ("cases"."kind" <> 'cash_shortage' or "cases"."shipment_id" is null));--> statement-breakpoint

-- ─── الفحص: تقرؤه الإدارة العامة، ويكتبه النظام ───
alter table ledger_checks enable row level security;
--> statement-breakpoint
create policy ledger_checks_read on ledger_checks for select using ((select app_sees_all()));
--> statement-breakpoint
create policy ledger_checks_write on ledger_checks for all using ((select app_scope()) = 'system');
--> statement-breakpoint
alter table account_checkpoints enable row level security;
--> statement-breakpoint
create policy account_checkpoints_all on account_checkpoints for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on ledger_checks, account_checkpoints to dahab_app;
