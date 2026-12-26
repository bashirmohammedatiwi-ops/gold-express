ALTER TABLE "processed_requests" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "created_by_member" integer;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD CONSTRAINT "processed_requests_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_member_of_merchant" FOREIGN KEY ("created_by_member","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipments_store_idx" ON "shipments" USING btree ("store_id","id") WHERE "shipments"."store_id" is not null;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD CONSTRAINT "processed_requests_one_side" CHECK (num_nonnulls("processed_requests"."actor_id", "processed_requests"."member_id") = 1);;
--> statement-breakpoint

-- ─── شحنات التاجر من تطبيقه ───
-- متاجر من يسأل: null لمن يرى الحساب كله، و{0} لمن لا متجر له، فيرى ما ليس له متجر
create function app_member_store_ids() returns integer[] language sql stable as $$
  select case when m.all_stores then null
    else coalesce((select array_agg(s.store_id) from merchant_member_stores s
      where s.member_id = m.id), '{0}') end
  from merchant_members m
  where m.id = app_member_id() and m.stopped_at is null
$$;
--> statement-breakpoint
create function app_member_sees_all() returns boolean language sql stable as $$
  select coalesce((select m.all_stores from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
create function app_member_only_own() returns boolean language sql stable as $$
  select coalesce((select m.only_own from merchant_members m where m.id = app_member_id()), false)
$$;
--> statement-breakpoint
create policy shipments_read_own on shipments for select using (
  merchant_id = (select app_merchant_id())
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
  and (not (select app_member_only_own()) or created_by_member = (select app_member_id()))
);
--> statement-breakpoint
create policy shipments_add_own on shipments for insert with check (
  merchant_id = (select app_merchant_id())
  and created_by_member = (select app_member_id())
  and status = 'new'
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
);
--> statement-breakpoint
-- قبل أن نستلمها فقط. بعدها كل تغيير طلب، ويكتبه النظام بعد فحصه
create policy shipments_change_own on shipments for update using (
  merchant_id = (select app_merchant_id())
  and status = 'new'
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
) with check (
  merchant_id = (select app_merchant_id()) and status in ('new', 'cancelled')
);
--> statement-breakpoint
create policy shipment_events_append_own on shipment_events for insert with check (
  member_id = (select app_member_id()) and actor_id is null
  and exists (select 1 from shipments s where s.id = shipment_id)
);
--> statement-breakpoint
create policy processed_requests_of_member on processed_requests for all
  using (member_id = (select app_member_id()));
--> statement-breakpoint

-- سياسة shipments_change_own تحصر التاجر في شحنته قبل استلامها، وهناك المبلغ والأجرة له.
-- وليس له أن ينقلها إلى متجر آخر
create or replace function guard_shipment_amounts() returns trigger language plpgsql as $$
begin
  if app_scope() is null then return new; end if;
  if (old.cod_amount, old.declared_value) is distinct from (new.cod_amount, new.declared_value)
    and not (app_merchant_id() is not null or app_may(array['shipments.write'])) then
    raise exception 'not allowed to change the amount of shipment %', old.number;
  end if;
  -- صاحب الشحنة هو صاحب مالها
  if (old.merchant_id, old.store_id) is distinct from (new.merchant_id, new.store_id)
    and not app_may(array['shipments.write']) then
    raise exception 'not allowed to change the owner of shipment %', old.number;
  end if;
  if (old.fee, old.destination_share) is distinct from (new.fee, new.destination_share)
    and not (app_merchant_id() is not null
      or app_may(array['shipments.write', 'shipments.follow_up'])) then
    raise exception 'not allowed to change the fee of shipment %', old.number;
  end if;
  return new;
end $$;
--> statement-breakpoint
create or replace function guard_shipment_custody() returns trigger language plpgsql as $$
declare
  custody constant text[] := array['attempts', 'listed_at', 'not_reached_at', 'not_reached_days',
    'kept_at', 'keep_extended_at', 'return_decided_at', 'attempt_failed_at', 'address_failed_at',
    'failure_reason', 'postponed_to', 'postponed_days', 'off_hours_at', 'planned_courier_id'];
begin
  if app_scope() is null or app_merchant_id() is not null or app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry',
    'shipments.store', 'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver'])
  then return new; end if;
  if to_jsonb(old) - custody is distinct from to_jsonb(new) - custody then
    raise exception 'not allowed to change shipment %', old.number;
  end if;
  return new;
end $$;
