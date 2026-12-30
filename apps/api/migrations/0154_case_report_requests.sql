ALTER TABLE "cases" ADD COLUMN "report_request_id" uuid;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "report_fingerprint" text;--> statement-breakpoint
CREATE UNIQUE INDEX "cases_report_request" ON "cases" USING btree ("report_request_id") WHERE "cases"."report_request_id" is not null;