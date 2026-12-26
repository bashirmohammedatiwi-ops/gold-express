ALTER TABLE "webhook_deliveries" ADD COLUMN "subject" text;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_order_idx" ON "webhook_deliveries" USING btree ("key_id","subject","id") WHERE "webhook_deliveries"."status" = 'waiting' and "webhook_deliveries"."error" is null;--> statement-breakpoint
update webhook_deliveries d set subject = coalesce(e.data ->> 'number', e.data ->> 'id')
  from api_events e where e.id = d.event_id and d.status = 'waiting';
--> statement-breakpoint

-- الكشف الذي أخبرنا أنه جاهز: يصل التاجر إلغاؤه ونقصه. والبديل يُكتب معتمداً من أوله، ومعه رقم ما حل محله
create or replace function tell_payout() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  was text := case tg_op when 'UPDATE' then old.status end;
  is_ready boolean := new.status = 'approved' and was is distinct from 'approved'
    and was is distinct from 'out';
  what text := case
    when new.status = 'paid' and was <> 'paid' then 'statement.paid'
    when is_ready then 'statement.ready'
    when was in ('approved', 'out') and new.status in ('cancelled', 'refused')
      then 'statement.cancelled'
    when was = 'approved' and new.status = 'approved' and new.amount <> old.amount
      then 'statement.changed' end;
begin
  if what is not null then
    perform tell_merchant(new.merchant_id, null, 'live', what,
      jsonb_build_object('id', new.id, 'amount',
        case what when 'statement.cancelled' then old.amount else new.amount end)
      || case when is_ready and new.replaces_id is not null
        then jsonb_build_object('replaces', new.replaces_id) else '{}' end);
  end if;
  return null;
end $$;
--> statement-breakpoint
drop trigger payouts_tell on payouts;
--> statement-breakpoint
create trigger payouts_tell after insert or update of status, amount on payouts
  for each row execute function tell_payout();
