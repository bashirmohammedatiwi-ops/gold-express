ALTER TABLE "customer_lookups" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD CONSTRAINT "customer_lookups_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_lookups_member_idx" ON "customer_lookups" USING btree ("member_id","at");--> statement-breakpoint
ALTER TABLE "customer_lookups" ADD CONSTRAINT "customer_lookups_one_asker" CHECK (num_nonnulls("customer_lookups"."actor_id", "customer_lookups"."member_id") = 1);
--> statement-breakpoint
-- إنشاء الشحنات من عمل هؤلاء، وليس صلاحية تُفتح لغيرهم
create function app_member_creates() returns boolean language sql stable as $$
  select coalesce((select m.job in ('owner', 'store_manager', 'order_entry') from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
-- موظف التاجر يبحث عن زبون من تطبيقه، بالحدود نفسها
create policy customer_card_settings_read_own on customer_card_settings for select
  using ((select app_member_creates()));
--> statement-breakpoint
create policy customer_lookups_read_own on customer_lookups for select
  using (member_id = (select app_member_id()));
--> statement-breakpoint
create policy customer_lookups_append_own on customer_lookups for insert with check (
  member_id = (select app_member_id()) and merchant_id = (select app_merchant_id())
  and (select app_member_creates())
);
--> statement-breakpoint
-- النظام يربط البحث بشحنته، لأن ما يتبع شحنة التاجر يُكتب بصلاحيته
create policy customer_lookups_use_own on customer_lookups for update
  using (member_id = (select app_member_id()) or (select app_scope()) = 'system');
--> statement-breakpoint
-- زبائن التاجر لموظفه من الشحنات التي يراها، وسياسة الشحنات تحصرها بمتاجره
create or replace function customer_addresses(p_phone text, p_merchant integer) returns table (
  name text, phone2 text, governorate text, area_id integer, address text,
  delivered_at timestamptz, used_at timestamptz
) language sql stable set search_path = public as $$
  with used as (
    select s.recipient_name, s.recipient_phone2, s.governorate, s.area_id, s.address, s.created_at,
      case when s.status in ('delivered', 'partially_delivered') then s.status_changed_at end
        as delivered_at,
      s.address_failed_at as failed_at
    from shipments s
    where s.recipient_phone = p_phone and s.status <> 'cancelled'
      and s.created_at > now() - interval '24 months'
      and (p_merchant is null or (s.merchant_id = p_merchant and (
        (select app_sees_all())
        or p_merchant = (select app_merchant_id())
        or s.origin_branch_id = any ((select app_branch_ids())::integer[])
      )))
  ),
  known as (
    select u.recipient_name, u.governorate, u.area_id, u.address,
      (array_agg(u.recipient_phone2 order by u.created_at desc)
        filter (where u.recipient_phone2 is not null))[1] as phone2,
      max(u.delivered_at) as delivered_at, max(u.created_at) as used_at,
      -- الفشل يخص العنوان، مهما كان الاسم الذي كُتب معه
      max(max(u.failed_at)) over (partition by u.governorate, u.area_id, u.address) as failed_at,
      max(max(u.delivered_at)) over (partition by u.governorate, u.area_id, u.address)
        as last_success
    from used u
    group by u.recipient_name, u.governorate, u.area_id, u.address
  )
  select k.recipient_name, k.phone2, k.governorate, k.area_id, k.address, k.delivered_at, k.used_at
  from known k
  where k.failed_at is null or k.failed_at < k.last_success
  order by k.delivered_at desc nulls last, k.used_at desc
$$;
--> statement-breakpoint
create or replace function shared_address(p_phone text)
returns table (governorate text, area_id integer, address text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_can('shipments.write') or app_member_creates()) then
    raise exception 'not allowed';
  end if;
  return query select c.governorate, c.area_id, c.address
    from customer_addresses(p_phone, null) c where c.delivered_at is not null limit 1;
end $$;
--> statement-breakpoint
drop function customer_lookup_usage(uuid, integer);
--> statement-breakpoint
-- ما استعمله الشخص والتاجر من الحدود. أعداد فقط، لأن أحداً لا يرى بحث زملائه
create function customer_lookup_usage(p_actor uuid, p_member integer, p_merchant integer) returns table (
  user_minute integer, user_day integer, merchant_strangers integer, merchant_unused integer,
  unsaved integer, awaiting_pickup integer, never_picked_up integer
) language sql stable security definer set search_path = public as $$
  -- الشخص نفسه عند كل تاجر يعمل عنده
  with person as (
    select array_agg(m.id) as member_ids from merchant_members m
    where m.person_id = (select one.person_id from merchant_members one where one.id = p_member)
  ),
  today as (
    select date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad' as start
  ),
  -- بحث اليوم، وما كُشف من عناوين زبائن غيره خلال شهر
  asked as (
    select l.*, (l.actor_id = p_actor or l.member_id = any ((select member_ids from person)::integer[]))
        is true as by_asker
    from customer_lookups l
    where l.at > now() - interval '31 days'
      and ((l.source = 'shared' and l.accepted_at is not null)
        or l.at >= (select least(start, now() - interval '1 minute') from today))
      and (l.actor_id = p_actor
      or l.member_id = any ((select member_ids from person)::integer[]) or l.merchant_id = p_merchant)
  ),
  searched as (
    select count(*) filter (where l.by_asker and l.at > now() - interval '1 minute')
        as user_minute,
      count(*) filter (where l.by_asker) as user_day,
      count(*) filter (where l.merchant_id = p_merchant and l.source <> 'own') as strangers,
      count(*) filter (where l.merchant_id = p_merchant and l.shipment_id is null) as unused
    from asked l
    where l.at >= (select least(start, now() - interval '1 minute') from today)
  ),
  -- كل عنوان كُشف لزبون تاجر آخر يبقى محسوباً حتى نستلم شحنته
  revealed as (
    select l.phone_fingerprint, l.by_asker,
      l.merchant_id = p_merchant as for_merchant, l.accepted_at,
      s.id is not null and s.status <> 'cancelled' as is_saved
    from asked l
    left join shipments s on s.id = l.shipment_id
    where l.source = 'shared' and l.accepted_at > now() - interval '30 days'
      and (s.id is null or s.status in ('new', 'cancelled'))
  ),
  counted as (
    select r.phone_fingerprint, r.by_asker, r.for_merchant,
      not r.is_saved and r.accepted_at >= today.start as is_unsaved,
      r.is_saved and r.accepted_at > now() - interval '3 days' as is_awaiting,
      r.accepted_at <= now() - interval '3 days' as is_never
    from revealed r cross join today
  )
  select s.user_minute::integer, s.user_day::integer, s.strangers::integer, s.unused::integer,
    greatest(
      count(distinct c.phone_fingerprint) filter (where c.is_unsaved and c.by_asker),
      count(distinct c.phone_fingerprint) filter (where c.is_unsaved and c.for_merchant)
    )::integer,
    (count(distinct c.phone_fingerprint) filter (where c.is_awaiting and c.for_merchant))::integer,
    greatest(
      count(distinct c.phone_fingerprint) filter (where c.is_never and c.by_asker),
      count(distinct c.phone_fingerprint) filter (where c.is_never and c.for_merchant)
    )::integer
  from searched s left join counted c on true
  group by s.user_minute, s.user_day, s.strangers, s.unused
$$;
--> statement-breakpoint
revoke all on function customer_lookup_usage(uuid, integer, integer) from public;
--> statement-breakpoint
grant execute on function customer_lookup_usage(uuid, integer, integer) to dahab_app;
