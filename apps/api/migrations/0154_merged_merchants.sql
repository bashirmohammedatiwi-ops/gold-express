ALTER TABLE "merchant_dues" DROP CONSTRAINT "merchant_dues_payee_id_partners_merchant_id_fk";
--> statement-breakpoint
ALTER TABLE "merchants" DROP CONSTRAINT "merchants_payee_id_partners_merchant_id_fk";
--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "merged_into" integer;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "pickup_courier_id" uuid;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "pickup_courier_id" uuid;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_payee_id_merchants_id_fk" FOREIGN KEY ("payee_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_payee_id_merchants_id_fk" FOREIGN KEY ("payee_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_merged_into_merchants_id_fk" FOREIGN KEY ("merged_into") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_pickup_courier_id_users_id_fk" FOREIGN KEY ("pickup_courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_pickup_courier_id_users_id_fk" FOREIGN KEY ("pickup_courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchants_merged_idx" ON "merchants" USING btree ("merged_into") WHERE "merchants"."merged_into" is not null;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_merged_is_closed" CHECK ("merchants"."merged_into" is null
        or (not "merchants"."is_active" and "merchants"."payee_id" is not distinct from "merchants"."merged_into"));