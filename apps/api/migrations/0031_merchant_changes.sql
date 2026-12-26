DROP INDEX "shipment_changes_open";--> statement-breakpoint
DROP INDEX "shipment_changes_live_idx";--> statement-breakpoint
ALTER TABLE "shipment_changes" ALTER COLUMN "asked_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "asked_by_member" integer;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "decided_by_name" text;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "decision_note" text;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_asked_by_member_merchant_members_id_fk" FOREIGN KEY ("asked_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shipment_changes_open" ON "shipment_changes" USING btree ("shipment_id","kind") WHERE "shipment_changes"."status" in ('asked', 'waiting', 'stuck');--> statement-breakpoint
CREATE INDEX "shipment_changes_live_idx" ON "shipment_changes" USING btree ("status","branch_id","id") WHERE "shipment_changes"."status" in ('asked', 'waiting', 'stuck');--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD CONSTRAINT "shipment_changes_one_asker" CHECK (num_nonnulls("shipment_changes"."asked_by", "shipment_changes"."asked_by_member") = 1);