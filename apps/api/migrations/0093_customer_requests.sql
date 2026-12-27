CREATE TABLE "customer_privacy" (
	"phone_fingerprint" text PRIMARY KEY NOT NULL,
	"masked_phone" text NOT NULL,
	"hides_address" boolean DEFAULT false NOT NULL,
	"score_from" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_removals" (
	"merchant_id" integer NOT NULL,
	"phone_fingerprint" text NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_removals_merchant_id_phone_fingerprint_pk" PRIMARY KEY("merchant_id","phone_fingerprint")
);
--> statement-breakpoint
CREATE TABLE "merchant_cards" (
	"merchant_id" integer PRIMARY KEY NOT NULL,
	"is_stopped" boolean DEFAULT false NOT NULL,
	"reopened_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "score_exclusions" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"ticket_id" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_card_settings" ALTER COLUMN "shares_addresses" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "customer_card_settings" ADD COLUMN "shares_scores" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_removals" ADD CONSTRAINT "customer_removals_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_cards" ADD CONSTRAINT "merchant_cards_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_exclusions" ADD CONSTRAINT "score_exclusions_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_exclusions" ADD CONSTRAINT "score_exclusions_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- البطاقة تبدأ مغلقة على غير زبائن التاجر نفسه، حتى تقرر الإدارة
update customer_card_settings set shares_addresses = false;
--> statement-breakpoint
-- لا يقرؤها من يبحث: السيرفر يفحصها بصلاحية النظام ويجيبه بما بقي
alter table customer_privacy enable row level security;
--> statement-breakpoint
create policy customer_privacy_all on customer_privacy for all
  using ((select app_may(array['tickets.work'])));
--> statement-breakpoint
alter table score_exclusions enable row level security;
--> statement-breakpoint
create policy score_exclusions_all on score_exclusions for all
  using ((select app_may(array['tickets.work'])));
--> statement-breakpoint
alter table merchant_cards enable row level security;
--> statement-breakpoint
create policy merchant_cards_all on merchant_cards for all
  using ((select app_can_for_company('merchants.write')));
--> statement-breakpoint
alter table customer_removals enable row level security;
--> statement-breakpoint
create policy customer_removals_all on customer_removals for all using (
  (select app_scope()) = 'system'
  or (merchant_id = (select app_merchant_id()) and (select app_member_creates()))
);
--> statement-breakpoint
grant select, insert, update, delete
  on customer_privacy, score_exclusions, merchant_cards, customer_removals to dahab_app;
--> statement-breakpoint
drop function customer_addresses(text, integer);
--> statement-breakpoint
-- p_since: حذفه التاجر من سجله، فلا يظهر له إلا ما جاء بعدها
create function customer_addresses(p_phone text, p_merchant integer, p_since timestamptz) returns table (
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
      and (p_since is null or s.created_at > p_since)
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
revoke all on function customer_addresses(text, integer, timestamptz) from public;
--> statement-breakpoint
grant execute on function customer_addresses(text, integer, timestamptz) to dahab_app;
--> statement-breakpoint
create or replace function shared_address(p_phone text)
returns table (governorate text, area_id integer, address text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_can('shipments.write') or app_member_creates()) then
    raise exception 'not allowed';
  end if;
  return query select c.governorate, c.area_id, c.address
    from customer_addresses(p_phone, null, null) c where c.delivered_at is not null limit 1;
end $$;
--> statement-breakpoint
create or replace function customer_lookup_usage(p_actor uuid, p_member integer, p_merchant integer) returns table (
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
    left join merchant_cards mc on mc.merchant_id = l.merchant_id
    where l.source = 'shared' and l.accepted_at > now() - interval '30 days'
      -- أعادت الإدارة فتحها له، فلا يُحسب ما قبلها
      and (mc.reopened_at is null or l.accepted_at > mc.reopened_at)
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
drop function customer_history(text, integer, boolean);
--> statement-breakpoint
-- p_since: يبدأ تقييمه منها. وما استُبعد باعتراضه لا يُحسب
create function customer_history(p_phone text, p_merchant integer, p_only_own boolean, p_since timestamptz) returns table (
  received integer, refused integer, unreached integer,
  -- وزن الأحدث 1 والأقدم من سنة نصف
  received_weight numeric, all_weight numeric,
  -- كل ما لم يستلمه من تاجر واحد غير السائل
  is_one_sided boolean
) language plpgsql stable security definer set search_path = public as $$
begin
  if not (app_can('shipments.write') or app_member_creates()) then
    raise exception 'not allowed';
  end if;
  return query
  with month as (
    select date_trunc('month', now() at time zone 'Asia/Baghdad') as this
  ),
  ended as materialized (
    select s.id, s.merchant_id, s.created_at, s.status,
      s.status_changed_at at time zone 'Asia/Baghdad' as ended_at
    from shipments s
    where s.recipient_phone = p_phone and s.status in ('delivered', 'partially_delivered', 'returned')
      and (not p_only_own or s.merchant_id = p_merchant)
      and (p_since is null or s.status_changed_at >= p_since)
      and not exists (select 1 from score_exclusions x where x.shipment_id = s.id)
    order by s.id desc limit 500
  ),
  outcomes as (
    select e.merchant_id, e.ended_at,
      case
        when e.status <> 'returned' then 'received'
        when visits.is_excused or calls.is_excused or stopped.is_excused then null
        when calls.is_refused then 'refused'
        when visits.last_reason in ('no_answer', 'not_available') and calls.is_unanswered
          then 'unreached'
      end as outcome
    from ended e cross join month
    left join lateral (
      select bool_or(v.is_late or v.reason in ('wrong_number', 'address_problem', 'unsuitable_product',
          'damaged_or_missing', 'wrong_content', 'price_difference', 'courier_problem',
          'stopped_by_merchant')) as is_excused,
        (array_agg(v.reason order by v.id desc))[1] as last_reason
      from (
        -- أول زيارة بعد موعد مثبت جاءت بعد يومه
        select ev.id, ev.type, ev.reason,
          coalesce((ev.at at time zone 'Asia/Baghdad')::date
            > (lag(ev.details ->> 'postponedTo') over (order by ev.id))::date, false) as is_late
        from shipment_events ev
        where ev.shipment_id = e.id and ev.at >= e.created_at
          and ev.type in ('fail_attempt', 'postpone', 'set_date')
      ) v where v.type = 'fail_attempt'
    ) visits on e.status = 'returned'
    left join lateral (
      select bool_or(c.result in ('never_ordered', 'our_fault', 'wrong_number', 'merchant_return'))
          as is_excused,
        bool_or(c.result = 'refused_on_arrival') as is_refused,
        bool_or(c.result = 'no_answer' and c.party = 'customer') as is_unanswered
      from follow_up_calls c where c.shipment_id = e.id
    ) calls on e.status = 'returned'
    left join lateral (
      select exists (
          select 1 from shipment_changes ch
          where ch.shipment_id = e.id and ch.kind = 'cancel' and ch.status in ('seen', 'done')
        ) or exists (
          select 1 from cases k where k.shipment_id = e.id and k.kind = 'false_failure'
            and k.closed_at is not null and k.outcome <> 'not_proven'
        ) as is_excused
    ) stopped on e.status = 'returned'
    where e.ended_at >= month.this - interval '23 months'
  ),
  weighed as (
    select o.outcome, o.merchant_id,
      case when o.ended_at >= month.this - interval '11 months' then 1 else 0.5 end as weight
    from outcomes o cross join month where o.outcome is not null
  )
  select (count(*) filter (where w.outcome = 'received'))::integer,
    (count(*) filter (where w.outcome = 'refused'))::integer,
    (count(*) filter (where w.outcome = 'unreached'))::integer,
    coalesce(sum(w.weight) filter (where w.outcome = 'received'), 0),
    coalesce(sum(w.weight), 0),
    count(distinct w.merchant_id) filter (where w.outcome <> 'received') = 1
      and min(w.merchant_id) filter (where w.outcome <> 'received') <> p_merchant
  from weighed w;
end $$;
--> statement-breakpoint
revoke all on function customer_history(text, integer, boolean, timestamptz) from public;
--> statement-breakpoint
grant execute on function customer_history(text, integer, boolean, timestamptz) to dahab_app;
