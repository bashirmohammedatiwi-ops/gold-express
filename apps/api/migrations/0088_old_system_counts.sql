ALTER TABLE "cash_counts" ADD COLUMN "is_old_counted" boolean;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD COLUMN "old_witness_name" text;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "cash_limit" bigint;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_old_witness" CHECK (coalesce("cash_counts"."is_old_counted", false) = ("cash_counts"."old_witness_name" is not null));