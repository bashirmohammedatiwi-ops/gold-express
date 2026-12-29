ALTER TABLE "merchant_dues" ADD COLUMN "kept_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
-- أقرب ما نعرفه لما راجعه الفرع قبل هذه النسخة
update payouts set reviewed_at = coalesce(approved_at, created_at) where status <> 'requested';
--> statement-breakpoint
create function payouts_reviewed() returns trigger language plpgsql as $$
begin
  if new.status = 'reviewed' and new.reviewed_at is null then new.reviewed_at := now(); end if;
  return new;
end $$;
--> statement-breakpoint
create trigger payouts_reviewed before insert or update of status on payouts
  for each row execute function payouts_reviewed();
--> statement-breakpoint
-- التوريد لا يحمل نقد دفعة راجعها الفرع. فإذا خرج السطر منها بعده فنقده ما زال في الصندوق،
-- ولا يحمله إلا توريد يخرج بعد الآن. وما حمله توريد خرج قبل المراجعة يبقى عند الإدارة
create function dues_kept() returns trigger language plpgsql security definer
  set search_path = public, pg_temp as $$
begin
  if exists (
    select from payouts p where p.id = old.payout_id and p.branch_id = old.branch_id
      and p.reviewed_at is not null
      and not exists (
        select from cash_transfers r
        where r.kind = 'remit' and r.branch_id = old.branch_id
          and r.sent_at > coalesce(old.kept_at, old.cash_at) and r.sent_at < p.reviewed_at
      )
  ) then new.kept_at := now(); end if;
  return new;
end $$;
--> statement-breakpoint
create trigger dues_kept before update of payout_id on merchant_dues for each row
  when (old.payout_id is not null and new.payout_id is null
    and old.cash_at is not null and new.paid_at is null)
  execute function dues_kept();
--> statement-breakpoint
create or replace view delivery_money with (security_invoker = true) as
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
    where s.branch_id = d.branch_id and s.sent_at > coalesce(d.kept_at, d.cash_at)
      and d.paid_at is null
    order by s.sent_at limit 1
  ) r on true
  where d.kind = 'delivery' and d.void_at is null
    and not exists (
      select from merchant_dues later where later.shipment_id = d.shipment_id
        and later.kind = 'delivery' and later.void_at is null and later.id > d.id
    );
