-- بطاقة الزبون: من يقرأ ماذا، وما يُحسب من سجل الشحنات. لا نسخة ثانية من بيانات الزبائن:
-- العناوين تُقرأ من الشحنات نفسها، فالإلغاء والتصحيح يظهران فوراً.

insert into customer_card_settings default values;
--> statement-breakpoint
alter table customer_card_settings enable row level security;
--> statement-breakpoint
create policy customer_card_settings_read on customer_card_settings for select
  using ((select app_sees_all()) or (select app_is_staff()));
--> statement-breakpoint
create policy customer_card_settings_write on customer_card_settings for update
  using ((select app_can_for_company('system.manage')));
--> statement-breakpoint
grant select, update on customer_card_settings to dahab_app;
--> statement-breakpoint

alter table customer_lookups enable row level security;
--> statement-breakpoint
create policy customer_lookups_read on customer_lookups for select
  using ((select app_sees_all()) or actor_id = (select app_user_id()));
--> statement-breakpoint
create policy customer_lookups_append on customer_lookups for insert with check (
  actor_id = (select app_user_id()) and (select app_can('shipments.write'))
  and exists (select 1 from merchants m where m.id = merchant_id)
);
--> statement-breakpoint
create policy customer_lookups_use on customer_lookups for update
  using (actor_id = (select app_user_id()));
--> statement-breakpoint
create policy customer_lookups_expire on customer_lookups for delete
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, delete on customer_lookups to dahab_app;
--> statement-breakpoint
-- من بحث وعمّن بحث لا يتغير بعد تسجيله
grant update (accepted_at, shipment_id) on customer_lookups to dahab_app;
--> statement-breakpoint

-- عناوين زبون في آخر 24 شهراً، والاسم مع كل عنوان. مع p_merchant: ما خرج منه من فروع نطاق المستخدم.
-- عنوان فشل بسببه التوصيل بعد آخر نجاح فيه لا يظهر.
create function customer_addresses(p_phone text, p_merchant integer) returns table (
  name text, phone2 text, governorate text, area_id integer, address text,
  delivered_at timestamptz, used_at timestamptz
) language sql stable set search_path = public as $$
  with used as (
    select s.recipient_name, s.recipient_phone2, s.governorate, s.area_id, s.address, s.created_at,
      case when s.status in ('delivered', 'partially_delivered') then s.status_changed_at end
        as delivered_at,
      case when s.failure_reason = 'address_problem'
        then coalesce(s.attempt_failed_at, s.status_changed_at) end as failed_at
    from shipments s
    where s.recipient_phone = p_phone and s.status <> 'cancelled'
      and s.created_at > now() - interval '24 months'
      and (p_merchant is null or (s.merchant_id = p_merchant and (
        (select app_sees_all())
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
revoke all on function customer_addresses(text, integer) from public;
--> statement-breakpoint
grant execute on function customer_addresses(text, integer) to dahab_app;
--> statement-breakpoint
-- آخر عنوان ناجح لزبون مسجل عند أي تاجر. الطريق الوحيد إليه، ولا يرجع اسماً ولا تاجراً ولا تاريخاً
create function shared_address(p_phone text)
returns table (governorate text, area_id integer, address text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not app_can('shipments.write') then raise exception 'not allowed'; end if;
  return query select c.governorate, c.area_id, c.address
    from customer_addresses(p_phone, null) c where c.delivered_at is not null limit 1;
end $$;
--> statement-breakpoint
revoke all on function shared_address(text) from public;
--> statement-breakpoint
grant execute on function shared_address(text) to dahab_app;
--> statement-breakpoint

-- ما استعمله الموظف والتاجر من الحدود. أعداد فقط، لأن الموظف لا يرى بحث زملائه
create function customer_lookup_usage(p_actor uuid, p_merchant integer) returns table (
  user_minute integer, user_day integer, merchant_strangers integer, merchant_unused integer,
  unsaved integer, awaiting_pickup integer, never_picked_up integer
) language sql stable security definer set search_path = public as $$
  with today as (
    select date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad' as start
  ),
  searched as (
    select count(*) filter (where l.actor_id = p_actor and l.at > now() - interval '1 minute')
        as user_minute,
      count(*) filter (where l.actor_id = p_actor) as user_day,
      count(*) filter (where l.merchant_id = p_merchant and l.source <> 'own') as strangers,
      count(*) filter (where l.merchant_id = p_merchant and l.shipment_id is null) as unused
    from customer_lookups l
    where l.at >= (select least(start, now() - interval '1 minute') from today)
      and (l.actor_id = p_actor or l.merchant_id = p_merchant)
  ),
  -- كل عنوان كُشف لزبون تاجر آخر يبقى محسوباً حتى نستلم شحنته
  revealed as (
    select l.phone_fingerprint, l.actor_id = p_actor as by_actor,
      l.merchant_id = p_merchant as for_merchant, l.accepted_at,
      s.id is not null and s.status <> 'cancelled' as is_saved
    from customer_lookups l
    left join shipments s on s.id = l.shipment_id
    where l.source = 'shared' and l.accepted_at > now() - interval '30 days'
      and l.at > now() - interval '31 days'
      and (l.actor_id = p_actor or l.merchant_id = p_merchant)
      and (s.id is null or s.status in ('new', 'cancelled'))
  ),
  counted as (
    select r.phone_fingerprint, r.by_actor, r.for_merchant,
      not r.is_saved and r.accepted_at >= today.start as is_unsaved,
      r.is_saved and r.accepted_at > now() - interval '3 days' as is_awaiting,
      r.accepted_at <= now() - interval '3 days' as is_never
    from revealed r cross join today
  )
  select s.user_minute::integer, s.user_day::integer, s.strangers::integer, s.unused::integer,
    greatest(
      count(distinct c.phone_fingerprint) filter (where c.is_unsaved and c.by_actor),
      count(distinct c.phone_fingerprint) filter (where c.is_unsaved and c.for_merchant)
    )::integer,
    (count(distinct c.phone_fingerprint) filter (where c.is_awaiting and c.for_merchant))::integer,
    greatest(
      count(distinct c.phone_fingerprint) filter (where c.is_never and c.by_actor),
      count(distinct c.phone_fingerprint) filter (where c.is_never and c.for_merchant)
    )::integer
  from searched s left join counted c on true
  group by s.user_minute, s.user_day, s.strangers, s.unused
$$;
--> statement-breakpoint
revoke all on function customer_lookup_usage(uuid, integer) from public;
--> statement-breakpoint
grant execute on function customer_lookup_usage(uuid, integer) to dahab_app;
--> statement-breakpoint
-- كم شحنة استلمنا من التاجر يومياً في آخر 14 يوماً. يقرأ آخر 50,000 شحنة له كحد أقصى
create function merchant_daily_pickups(p_merchant integer) returns numeric
language sql stable security definer set search_path = public as $$
  select count(*) / 14.0 from (
    select s.status, s.created_at from shipments s
    where s.merchant_id = p_merchant order by s.id desc limit 50000
  ) recent
  where recent.created_at > now() - interval '14 days' and recent.status not in ('new', 'cancelled')
$$;
--> statement-breakpoint
revoke all on function merchant_daily_pickups(integer) from public;
--> statement-breakpoint
grant execute on function merchant_daily_pickups(integer) to dahab_app;
