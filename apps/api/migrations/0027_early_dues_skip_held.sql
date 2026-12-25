-- ما حجزته قضية لا يُدفع عند التسليم. سقط هذا الشرط عندما أُعيد تعريف العرض في 0024
create or replace view early_dues with (security_invoker = true) as
  select d.id, e.merchant_id, m.branch_id, d.amount
  from early_pays e
  join merchants m on m.id = e.merchant_id
  cross join lateral (
    select w.id, w.amount, sum(w.amount) over (order by w.at, w.id) as running
    from merchant_dues w
    where w.merchant_id = e.merchant_id and w.cash_at is null and w.void_at is null
      and w.payout_id is null and w.is_proven and w.amount > 0 and w.at >= e.starts_at
      and w.held_by_case_id is null
  ) d
  where e.status = 'active' and e.paused_at is null
    and (e.ends_at is null or e.ends_at > now())
    and d.running <= e.ceiling - early_pay_used(e.merchant_id)
    and not has_open_advance(e.merchant_id);
