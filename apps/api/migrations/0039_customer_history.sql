-- ماذا فعل الزبون بطلباته في آخر 24 شهراً، والشهر الحالي منها. أعداد فقط: لا تاجر ولا بضاعة ولا تاريخ.
-- يُحسب من الشحنات وأحداثها عند القراءة، فتصحيح نتيجة أو ثبوت تعثر كاذب يغيّره فوراً.
-- ما لم يستلمه يُحسب عليه إذا كان السبب منه وحده وأكدته مكالمة من المتابعة، وإلا فلا أثر له.
create function customer_history(p_phone text, p_merchant integer, p_only_own boolean) returns table (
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
revoke all on function customer_history(text, integer, boolean) from public;
--> statement-breakpoint
grant execute on function customer_history(text, integer, boolean) to dahab_app;
