CREATE TABLE "notices" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"member_id" integer,
	"merchant_id" integer,
	"user_id" uuid,
	"kind" text NOT NULL,
	"about" text NOT NULL,
	"data" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	"pushed_at" timestamp with time zone,
	CONSTRAINT "notices_one_reader" CHECK (num_nonnulls("notices"."member_id", "notices"."user_id") = 1
        and ("notices"."member_id" is null) = ("notices"."merchant_id" is null))
);
--> statement-breakpoint
CREATE TABLE "push_devices" (
	"token" text PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"member_session_id" uuid,
	"session_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_devices_member_session_id_unique" UNIQUE("member_session_id"),
	CONSTRAINT "push_devices_session_id_unique" UNIQUE("session_id"),
	CONSTRAINT "push_devices_one_session" CHECK (num_nonnulls("push_devices"."member_session_id", "push_devices"."session_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "notices" ADD CONSTRAINT "notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notices" ADD CONSTRAINT "notices_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_member_session_id_merchant_sessions_id_fk" FOREIGN KEY ("member_session_id") REFERENCES "public"."merchant_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notices_member_idx" ON "notices" USING btree ("member_id","id") WHERE "notices"."member_id" is not null;--> statement-breakpoint
CREATE INDEX "notices_user_idx" ON "notices" USING btree ("user_id","id") WHERE "notices"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "notices_unread_idx" ON "notices" USING btree ("kind","about") WHERE "notices"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notices_at_idx" ON "notices" USING btree ("at");--> statement-breakpoint

-- ===== كُتب باليد =====

alter table notices enable row level security;--> statement-breakpoint
create policy notices_read on notices for select using (
  (select app_scope()) = 'system' or member_id = (select app_member_id())
  or user_id = (select app_user_id())
);--> statement-breakpoint
create policy notices_change on notices for update using (
  (select app_scope()) = 'system' or member_id = (select app_member_id())
  or user_id = (select app_user_id())
);--> statement-breakpoint
create policy notices_add on notices for insert with check ((select app_scope()) = 'system');--> statement-breakpoint
create policy notices_remove on notices for delete using ((select app_scope()) = 'system');--> statement-breakpoint
grant select, insert, delete, update (read_at, pushed_at) on notices to dahab_app;--> statement-breakpoint

-- رمز الهاتف يكفي ليصله شيء، فلا يقرؤه إلا النظام
alter table push_devices enable row level security;--> statement-breakpoint
create policy push_devices_system on push_devices for all using ((select app_scope()) = 'system');--> statement-breakpoint
grant select, insert, update, delete on push_devices to dahab_app;--> statement-breakpoint

-- ─── من يصله ───
-- ما يحتاجه التنبيه من صلاحيات merchant-team.ts. اختبار يقارن الاثنين لكل عمل
create function member_has(p_job text, p_powers text[], p_power text) returns boolean
language sql immutable as $$
  select p_job = 'owner' or case p_power
    when 'changes.request' then p_job in ('store_manager', 'customer_service')
    when 'shipments.handover' then p_job in ('store_manager', 'packing')
    else p_power = any (p_powers) end
$$;--> statement-breakpoint

-- من فريق التاجر من يعمل في هذا المتجر ويستطيع ما يطلبه التنبيه. ومن يرى قسماً يصله ما يخص
-- شحنة يراها وحده: لا عدد ولا موعد، ففيهما ما لا يراه
create function members_to_tell(p_merchant integer, p_store integer, p_shipment bigint, p_powers text[])
returns table (member_id integer, is_owner boolean) language sql stable security definer
set search_path = public as $$
  select m.id, m.job = 'owner'
  from merchant_members m left join shipments s on s.id = p_shipment
  where m.merchant_id = p_merchant and m.joined_at is not null and m.stopped_at is null
    and exists (select 1 from unnest(p_powers) power where member_has(m.job, m.powers, power))
    and (m.all_stores or coalesce(case when p_shipment is null then p_store else s.store_id end, 0)
      = any (coalesce((select array_agg(x.store_id) from merchant_member_stores x
        where x.member_id = m.id), '{0}')))
    and ((not m.only_own and m.governorates = '{}')
      or (s.id is not null and (not m.only_own or s.created_by_member = m.id)
        and (m.governorates = '{}' or s.governorate = any (m.governorates))))
$$;--> statement-breakpoint

create function notify_members(
  p_merchant integer, p_store integer, p_shipment bigint, p_powers text[],
  p_kind text, p_about text, p_data jsonb
) returns void language sql security definer set search_path = public as $$
  insert into notices (member_id, merchant_id, kind, about, data)
  select t.member_id, p_merchant, p_kind, p_about, p_data
  from members_to_tell(p_merchant, p_store, p_shipment, p_powers) t
$$;--> statement-breakpoint

-- انتهى ما ينتظره: من لم يقرأه لا يُسأل عنه، ومن لم يحن وقته لا يصله
create function settle_notices(p_kind text, p_about text) returns void language sql
security definer set search_path = public as $$
  delete from notices where kind = p_kind and about = p_about and read_at is null and at > now();
  update notices set read_at = now() where kind = p_kind and about = p_about and read_at is null;
$$;--> statement-breakpoint
revoke execute on function
  members_to_tell(integer, integer, bigint, text[]),
  notify_members(integer, integer, bigint, text[], text, text, jsonb),
  settle_notices(text, text) from public;--> statement-breakpoint

-- ─── متى ───
-- كلها عند تغيّر الصف، فلا يُنسى طريق من طرقه. ومن غيّره قد لا يرى التاجر، فتعمل بصلاحية المالك
create function notice_of_amount() returns trigger language plpgsql security definer
set search_path = public as $$
declare
  about record;
begin
  select merchant_id, number, holder_user_id into about from shipments where id = new.shipment_id;
  if tg_op = 'INSERT' then
    if new.asked_by is null or new.status <> 'waiting' then return null; end if;
    insert into notices (member_id, merchant_id, kind, about, data, at)
    select t.member_id, about.merchant_id, 'amount', about.number,
      jsonb_build_object('kind', new.kind),
      case when t.is_owner then greatest(new.owner_from, now()) else now() end
    from members_to_tell(about.merchant_id, null, new.shipment_id, array['amount.approve']) t
    -- صاحب الحساب يصله بعد من يعمل عنده، أو وحده إذا تجاوز حدهم
    where t.is_owner or not new.owner_only;
  elsif old.status = 'waiting' and new.status <> 'waiting' then
    perform settle_notices('amount', about.number);
    -- ما وافق عليه التاجر يصل المندوب تغييراً على شحنته
    if new.status in ('refused', 'expired') and new.asked_by = about.holder_user_id then
      insert into notices (user_id, kind, about, data)
      values (new.asked_by, 'amount_answer', about.number, jsonb_build_object('status', new.status));
    end if;
  elsif new.owner_only and not old.owner_only then
    -- مرّره الموظف إلى صاحب الحساب، فلا ينتظر وقته
    update notices set read_at = now()
      where kind = 'amount' and notices.about = about.number and read_at is null and at <= now();
    update notices set at = now()
      where kind = 'amount' and notices.about = about.number and read_at is null and at > now();
  end if;
  return null;
end $$;--> statement-breakpoint
create trigger amount_requests_notice after insert or update of status on amount_requests
  for each row execute function notice_of_amount();--> statement-breakpoint

-- تاجر كبير له عشرات في اليوم: ما يصل قبل أن يفتح السابق يُجمع معه، ولا يرن هاتفه مرتين في ساعة
create function notice_of_fix() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  with reader as (
    select t.member_id from members_to_tell(new.merchant_id, null, new.id, array['changes.request']) t
  ), unread as (
    delete from notices n using reader r
    where n.member_id = r.member_id and n.kind = 'fix' and n.read_at is null
    returning n.member_id, (n.data ->> 'count')::integer as count, n.pushed_at
  )
  insert into notices (member_id, merchant_id, kind, about, data, pushed_at)
  select r.member_id, new.merchant_id, 'fix', new.number,
    jsonb_build_object('count', coalesce(u.count, 0) + 1, 'need',
      case when new.address_failed_at is distinct from old.address_failed_at
        then 'address' else 'phone' end),
    case when u.pushed_at > now() - interval '1 hour' then u.pushed_at end
  from reader r left join unread u on u.member_id = r.member_id;
  return null;
end $$;--> statement-breakpoint
create trigger shipments_notice after update of attempt_failed_at, address_failed_at on shipments
  for each row when (
    new.status not in ('delivered', 'partially_delivered', 'returned', 'lost', 'cancelled')
    and new.direction <> 'return' and new.return_decided_at is null
    and ((new.address_failed_at is not null and old.address_failed_at is null)
      or (new.failure_reason = 'wrong_number'
        and new.attempt_failed_at is distinct from old.attempt_failed_at))
  ) execute function notice_of_fix();--> statement-breakpoint

create function notice_of_change() returns trigger language plpgsql security definer
set search_path = public as $$
declare
  about record;
  was text := case tg_op when 'UPDATE' then old.status end;
begin
  if new.status is not distinct from was then return null; end if;
  select merchant_id, number into about from shipments where id = new.shipment_id;
  if was = 'stuck' then perform settle_notices('answer', about.number); end if;
  if was = 'waiting' and new.place = 'courier' then
    perform settle_notices('change', about.number);
  end if;
  if new.status = 'stuck' and new.asker = 'merchant' then
    perform notify_members(about.merchant_id, null, new.shipment_id, array['changes.request'],
      'answer', about.number, jsonb_build_object('kind', new.kind));
  elsif new.status = 'waiting' and new.place = 'courier' and new.holder_id is not null
    and new.asked_by is distinct from new.holder_id then
    insert into notices (user_id, kind, about, data)
    values (new.holder_id, 'change', about.number, jsonb_build_object('kind', new.kind));
  end if;
  return null;
end $$;--> statement-breakpoint
create trigger shipment_changes_notice after insert or update of status on shipment_changes
  for each row execute function notice_of_change();--> statement-breakpoint

create function notice_of_count() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if new.status is not distinct from old.status then return null; end if;
  if old.status = 'confirming' then perform settle_notices('count', new.id::text); end if;
  if new.status = 'confirming' then
    perform notify_members(new.merchant_id, new.store_id, null, array['shipments.handover'],
      'count', new.id::text, jsonb_build_object('kind', new.kind));
  end if;
  return null;
end $$;--> statement-breakpoint
create trigger handovers_notice after update of status on handovers
  for each row execute function notice_of_count();--> statement-breakpoint

create function notice_of_pickup() returns trigger language plpgsql security definer
set search_path = public as $$
declare
  was_with uuid := case tg_op when 'UPDATE' then old.courier_id end;
  was text := case tg_op when 'UPDATE' then old.status end;
  about text := new.id::text;
begin
  if new.courier_id is distinct from was_with or new.ended_at is not null then
    perform settle_notices('pickup_given', about);
  end if;
  if new.courier_id is distinct from was_with and new.courier_id is not null
    and new.ended_at is null then
    insert into notices (user_id, kind, about, data)
    select new.courier_id, 'pickup_given', about, jsonb_build_object(
      'merchantName', m.name, 'day', new.day, 'part', new.part)
    from merchants m where m.id = new.merchant_id;
  end if;
  if new.status = 'on_way' and was is distinct from 'on_way' then
    perform notify_members(new.merchant_id, new.store_id, null, array['shipments.handover'],
      'pickup', about, jsonb_build_object('what', 'on_way', 'courierName', new.courier_name));
  elsif tg_op = 'UPDATE' and new.missed_at is distinct from old.missed_at
    and new.missed_at is not null then
    perform settle_notices('pickup', about);
    perform notify_members(new.merchant_id, new.store_id, null, array['shipments.handover'],
      'pickup', about, jsonb_build_object('what', 'missed', 'courierName', null));
  end if;
  return null;
end $$;--> statement-breakpoint
create trigger pickups_notice after insert or update of status, courier_id, missed_at on pickups
  for each row execute function notice_of_pickup();--> statement-breakpoint

-- الرد لمن سأل. فإن خرج من عمله، أو كان السؤال بالهاتف أو من نظام التاجر، فلصاحب الحساب
create function notice_of_ticket() returns trigger language plpgsql security definer
set search_path = public as $$
declare
  about record;
begin
  select id, merchant_id, opened_by_member into about from tickets
    where id = new.ticket_id and asker = 'merchant' and merchant_id is not null;
  if not found then return null; end if;
  insert into notices (member_id, merchant_id, kind, about, data)
  select m.id, m.merchant_id, 'ticket', about.id::text, jsonb_build_object('what', new.kind)
  from merchant_members m where m.merchant_id = about.merchant_id
    and m.joined_at is not null and m.stopped_at is null
    and m.id = coalesce(
      (select o.id from merchant_members o where o.id = about.opened_by_member
        and o.joined_at is not null and o.stopped_at is null),
      (select o.id from merchant_members o where o.merchant_id = about.merchant_id
        and o.job = 'owner'));
  return null;
end $$;--> statement-breakpoint
create trigger ticket_events_notice after insert on ticket_events for each row
  when (new.kind in ('reply', 'ask', 'solve') and new.member_id is null)
  execute function notice_of_ticket();--> statement-breakpoint

create function notice_of_payout() returns trigger language plpgsql security definer
set search_path = public as $$
declare
  what text := case
    when new.status = 'paid' and old.status <> 'paid' then 'paid'
    when new.status = 'approved' and old.status not in ('approved', 'out') then 'ready'
    when old.status in ('approved', 'out') and new.status in ('cancelled', 'refused')
      then 'stopped' end;
begin
  if what is not null then
    perform notify_members(new.merchant_id, null, null, array['money.use'],
      'payout', new.id::text, jsonb_build_object('what', what));
  end if;
  return null;
end $$;--> statement-breakpoint
create trigger payouts_notice after update of status on payouts
  for each row execute function notice_of_payout();--> statement-breakpoint

create function notice_of_compensation() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  perform notify_members(new.merchant_id, null, new.shipment_id, array['claims.open', 'money.use'],
    'compensation', new.id::text, jsonb_build_object('isApproved', new.status = 'approved',
      'number', (select number from shipments where id = new.shipment_id)));
  return null;
end $$;--> statement-breakpoint
create trigger compensations_notice after update of status on compensations for each row
  when (new.status in ('approved', 'rejected') and new.status is distinct from old.status)
  execute function notice_of_compensation();--> statement-breakpoint

create function notice_of_report() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into notices (user_id, kind, about, data)
  values (new.courier_id, 'report_answer', new.id::text, '{}');
  return null;
end $$;--> statement-breakpoint
create trigger courier_reports_notice after update of answer on courier_reports for each row
  when (new.answer is not null and old.answer is null) execute function notice_of_report();
