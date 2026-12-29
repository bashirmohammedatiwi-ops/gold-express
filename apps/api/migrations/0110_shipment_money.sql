CREATE TABLE "store_entries" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
-- يُملأ قبل قيوده وفهرسه: مليونان في ثوانٍ بدل نصف دقيقة. صف الشحنة نفسه لا يُمس
INSERT INTO "store_entries" SELECT "shipment_id", min("at") FROM "shipment_events" WHERE "type" = 'warehouse_in' GROUP BY "shipment_id";
--> statement-breakpoint
DROP INDEX "shipments_delivered_at_idx";--> statement-breakpoint
ALTER TABLE "store_entries" ADD CONSTRAINT "store_entries_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "store_entries_at_idx" ON "store_entries" USING btree ("at","shipment_id");--> statement-breakpoint
CREATE INDEX "merchant_dues_open_idx" ON "merchant_dues" USING btree ("shipment_id") WHERE "merchant_dues"."kind" = 'delivery' and "merchant_dues"."void_at" is null
          and ("merchant_dues"."paid_at" is null or "merchant_dues"."cash_at" is null);--> statement-breakpoint
CREATE INDEX "shipments_moved_idx" ON "shipments" USING btree ("status_changed_at");--> statement-breakpoint
CREATE INDEX "cash_transfers_remit_idx" ON "cash_transfers" USING btree ("branch_id","sent_at") WHERE "cash_transfers"."kind" = 'remit' and "cash_transfers"."sent_at" is not null;
--> statement-breakpoint

--- ─── متى دخلت كل شحنة المخزن ───
-- من يرى الشحنة يصل إليه منها، وسياستها تحرسها. فيه رقم ووقت فقط، فلا نفحص الشحنة مرتين
alter table store_entries enable row level security;
--> statement-breakpoint
create policy store_entries_read on store_entries for select using ((select app_is_staff()));
--> statement-breakpoint
create policy store_entries_write on store_entries for all using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select on store_entries to dahab_app;
--> statement-breakpoint
create function note_store_entry() returns trigger language plpgsql security definer
  set search_path = public as $$
begin
  insert into store_entries values (new.shipment_id, new.at) on conflict do nothing;
  return null;
end $$;
--> statement-breakpoint
create trigger shipment_events_note_entry after insert on shipment_events
  for each row when (new.type = 'warehouse_in') execute function note_store_entry();
--> statement-breakpoint

--- ─── أين مال كل شحنة. لا عمود يُحدَّث ولا بيانات تُملأ: كله من الدفتر ومستنداته ───
-- ما يلزم لمعرفة المكان من التوريد والدفعة، بلا مبلغ ولا اسم. من يرى الشحنة يعرف أين مالها
-- ولو لم يكن ممن يفتح التوريدات
create view remit_steps as
  select id, branch_id, sent_at, received_at from cash_transfers
  where kind = 'remit' and sent_at is not null and (select app_is_staff());
--> statement-breakpoint
create view open_payouts as
  select id, branch_id, status from payouts
  where status in ('requested', 'reviewed', 'approved', 'out') and (select app_is_staff());
--> statement-breakpoint
-- التوريد يحمل كل ما في الصندوق إلا دفعات راجعها الفرع، فأول توريد خرج بعد عدّ نقدها حملها.
-- ما أُلغي تسليمه بعد دفعه ثم سُلّم ثانية له سطران، والأخير هو حاله
create view delivery_money with (security_invoker = true) as
  select d.id, d.shipment_id, d.closing_id, d.payout_id, r.id as remit_id, d.cash_at, d.paid_at,
    case
      when d.paid_at is not null then 'paid'
      when p.status = 'out' then 'out'
      when d.held_by_case_id is not null or d.waits_for is not null then 'held'
      when d.payout_id is not null then 'reserved'
      when d.cash_at is null then 'waiting'
      else 'available'
    end as due,
    case
      when d.cash = 0 then null
      when d.cash_at is null then case when d.carrier_id is null then 'courier' else 'carrier' end
      when d.paid_at is not null then 'paid'
      when p.status = 'out' then 'to_merchant'
      when d.carrier_id is not null then 'company'
      when p.status in ('reviewed', 'approved') and p.branch_id = d.branch_id then 'branch'
      when r.id is null then 'branch'
      when r.received_at is null then 'to_company'
      else 'company'
    end as place
  from merchant_dues d
  left join open_payouts p on p.id = d.payout_id and d.paid_at is null
  left join lateral (
    select s.id, s.received_at from remit_steps s
    where s.branch_id = d.branch_id and s.sent_at > d.cash_at and d.paid_at is null
    order by s.sent_at limit 1
  ) r on true
  where d.kind = 'delivery' and d.void_at is null
    and not exists (
      select from merchant_dues later where later.shipment_id = d.shipment_id
        and later.kind = 'delivery' and later.void_at is null and later.id > d.id
    );
--> statement-breakpoint

grant select on remit_steps, open_payouts, delivery_money to dahab_app;
