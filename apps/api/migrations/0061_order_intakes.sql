CREATE TABLE "intake_orders" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "intake_orders_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent" jsonb NOT NULL,
	"reference" text,
	"problem" text,
	"number" text
);
--> statement-breakpoint
CREATE TABLE "key_intakes" (
	"key_id" integer PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"paths" jsonb,
	"in_thousands" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "key_intakes_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "intake_orders" ADD CONSTRAINT "intake_orders_key_id_key_intakes_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."key_intakes"("key_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_intakes" ADD CONSTRAINT "key_intakes_key_id_merchant_keys_member_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."merchant_keys"("member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "intake_orders_key_idx" ON "intake_orders" USING btree ("key_id","id");--> statement-breakpoint
CREATE INDEX "intake_orders_open_idx" ON "intake_orders" USING btree ("key_id","id") WHERE "intake_orders"."number" is null;--> statement-breakpoint
CREATE INDEX "intake_orders_at_idx" ON "intake_orders" USING btree ("created_at");--> statement-breakpoint
alter table key_intakes enable row level security;
--> statement-breakpoint
create policy key_intakes_system on key_intakes for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy key_intakes_owner on key_intakes for all using (
  (select app_member_is_owner())
  and exists (select 1 from merchant_keys k where k.member_id = key_id)
);
--> statement-breakpoint
grant select, insert, update, delete on key_intakes to dahab_app;
--> statement-breakpoint
alter table intake_orders enable row level security;
--> statement-breakpoint
create policy intake_orders_system on intake_orders for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy intake_orders_owner on intake_orders for select using (
  (select app_member_is_owner())
  and exists (select 1 from merchant_keys k where k.member_id = key_id)
);
--> statement-breakpoint
grant select, insert, update, delete on intake_orders to dahab_app;
