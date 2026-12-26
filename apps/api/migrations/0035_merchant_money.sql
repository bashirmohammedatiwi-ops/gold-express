ALTER TABLE "payouts" ALTER COLUMN "prepared_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "payout_method" text DEFAULT 'at_branch' NOT NULL;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "payout_receivers" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "payouts_held_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "asked_by_member" integer;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "owner_by" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "confirmed_by_member" integer;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_asked_by_member_merchant_members_id_fk" FOREIGN KEY ("asked_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_confirmed_by_member_merchant_members_id_fk" FOREIGN KEY ("confirmed_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payouts_asker_idx" ON "payouts" USING btree ("asked_by_member") WHERE "payouts"."asked_by_member" is not null;--> statement-breakpoint
CREATE INDEX "payouts_owner_by_idx" ON "payouts" USING btree ("owner_by") WHERE "payouts"."owner_by" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_request" ON "payouts" USING btree ("merchant_id","request_id");--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_one_asker" CHECK (num_nonnulls("payouts"."prepared_by", "payouts"."asked_by_member") = 1);
--> statement-breakpoint

-- ─── دفعات التاجر يقرؤها من له صلاحية المال وحده. أسطرها وأرصدتها تقرؤها الخدمة بصلاحية النظام ───
create function app_member_has_money() returns boolean language sql stable as $$
  select coalesce((select 'money.use' = any (m.powers) from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
create policy payouts_read_own on payouts for select using (
  merchant_id = (select app_merchant_id()) and (select app_member_has_money())
);
