ALTER TABLE "amount_requests" DROP CONSTRAINT "amount_requests_amounts";--> statement-breakpoint
DROP INDEX "shipments_delivered_idx";--> statement-breakpoint
ALTER TABLE "amount_requests" ADD COLUMN "kind" text DEFAULT 'amount' NOT NULL;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD COLUMN "back_pieces" integer;--> statement-breakpoint
ALTER TABLE "amount_requests" ADD COLUMN "back_what" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "split_from_id" bigint;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_split_from_id_shipments_id_fk" FOREIGN KEY ("split_from_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipments_split_idx" ON "shipments" USING btree ("split_from_id") WHERE "shipments"."split_from_id" is not null;--> statement-breakpoint
CREATE INDEX "shipments_delivered_idx" ON "shipments" USING btree ("current_branch_id","status_changed_at") WHERE "shipments"."status" in ('delivered', 'partially_delivered');--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_back" CHECK (num_nonnulls("amount_requests"."back_pieces", "amount_requests"."back_what") = case "amount_requests"."kind" when 'amount' then 0 else 2 end);--> statement-breakpoint
ALTER TABLE "amount_requests" ADD CONSTRAINT "amount_requests_amounts" CHECK ("amount_requests"."after" >= 0 and ("amount_requests"."kind" <> 'amount' or "amount_requests"."before" <> "amount_requests"."after"));