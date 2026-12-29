CREATE INDEX "merchant_dues_boxed_idx" ON "merchant_dues" USING btree ("branch_id",(coalesce("kept_at", "cash_at"))) WHERE "merchant_dues"."kind" = 'delivery' and "merchant_dues"."void_at" is null
          and "merchant_dues"."paid_at" is null and "merchant_dues"."cash_at" is not null;--> statement-breakpoint
CREATE INDEX "merchant_dues_waits_idx" ON "merchant_dues" USING btree ("id") WHERE "merchant_dues"."waits_for" is not null;--> statement-breakpoint
CREATE INDEX "merchant_dues_paid_idx" ON "merchant_dues" USING btree ("shipment_id") WHERE "merchant_dues"."kind" = 'delivery' and "merchant_dues"."void_at" is null and "merchant_dues"."paid_at" is not null;
--> statement-breakpoint
CREATE INDEX "cash_transfers_on_way_idx" ON "cash_transfers" USING btree ("branch_id","sent_at") WHERE "cash_transfers"."kind" = 'remit' and "cash_transfers"."sent_at" is not null and "cash_transfers"."received_at" is null;
--> statement-breakpoint
-- ─── من أين نبدأ حين يُسأل «أين مالها» عن مكان قليل. أوقات وأرقام فروع بلا مبلغ، كما في remit_steps ───
create view branch_remits as
  select b.id as branch_id, (
    select r.sent_at from cash_transfers r
    where r.kind = 'remit' and r.sent_at is not null and r.branch_id = b.id
    order by r.sent_at desc limit 1
  ) as last_at
  from branches b where (select app_is_staff());
--> statement-breakpoint
create view remits_on_way as
  select r.branch_id, r.sent_at, (
    select p.sent_at from cash_transfers p
    where p.kind = 'remit' and p.sent_at is not null and p.branch_id = r.branch_id
      and p.sent_at < r.sent_at
    order by p.sent_at desc limit 1
  ) as previous_at
  from cash_transfers r
  where r.kind = 'remit' and r.sent_at is not null and r.received_at is null
    and (select app_is_staff());
--> statement-breakpoint
grant select on branch_remits, remits_on_way to dahab_app;
