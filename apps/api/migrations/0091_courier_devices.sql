CREATE TABLE "device_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text,
	"user_agent" text,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"is_approved" boolean,
	CONSTRAINT "device_requests_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "device_requests_decision_check" CHECK (("device_requests"."decided_at" is null) = ("device_requests"."is_approved" is null) and ("device_requests"."decided_at" is null) = ("device_requests"."decided_by" is null))
);
--> statement-breakpoint
ALTER TABLE "merchant_people" ADD COLUMN "totp_shown_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "device_request_id" uuid;--> statement-breakpoint
ALTER TABLE "device_requests" ADD CONSTRAINT "device_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_requests" ADD CONSTRAINT "device_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "device_requests_user_idx" ON "device_requests" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_request_id_device_requests_id_fk" FOREIGN KEY ("device_request_id") REFERENCES "public"."device_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
alter table device_requests enable row level security;--> statement-breakpoint
create policy device_requests_system on device_requests for all using ((select app_scope()) = 'system');--> statement-breakpoint
grant select, insert, update, delete on device_requests to dahab_app;
