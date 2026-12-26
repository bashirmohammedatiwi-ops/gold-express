CREATE TABLE "merchant_keys" (
	"member_id" integer PRIMARY KEY NOT NULL,
	"merchant_id" integer NOT NULL,
	"name" text NOT NULL,
	"mode" text NOT NULL,
	"work" text NOT NULL,
	"key_hash" text NOT NULL,
	"tail" text NOT NULL,
	"old_hash" text,
	"old_ends_at" timestamp with time zone,
	"addresses" text[] NOT NULL,
	"paused_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_keys_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "merchant_keys_old_hash_unique" UNIQUE("old_hash"),
	CONSTRAINT "merchant_keys_old_ends" CHECK (("merchant_keys"."old_hash" is null) = ("merchant_keys"."old_ends_at" is null))
);
--> statement-breakpoint
ALTER TABLE "merchant_members" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD CONSTRAINT "merchant_keys_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD CONSTRAINT "merchant_keys_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_keys_merchant_idx" ON "merchant_keys" USING btree ("merchant_id");--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "merchant_members_key_is_no_person" CHECK ("merchant_members"."phone" is not null
        or ("merchant_members"."person_id" is null and "merchant_members"."invite_ends_at" is null and "merchant_members"."job" <> 'owner'));--> statement-breakpoint

-- ─── مفاتيح الربط: يديرها صاحب الحساب، ويراها من يرى التاجر عندنا ───
alter table merchant_keys enable row level security;
--> statement-breakpoint
create policy merchant_keys_read on merchant_keys for select using (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and (select app_member_is_owner()))
  or ((select app_is_staff()) and exists (select 1 from merchants m where m.id = merchant_id))
);
--> statement-breakpoint
create policy merchant_keys_add on merchant_keys for insert with check (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and (select app_member_is_owner()))
);
--> statement-breakpoint
create policy merchant_keys_change on merchant_keys for update using (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and (select app_member_is_owner()))
);
--> statement-breakpoint
grant select, insert, update on merchant_keys to dahab_app;
