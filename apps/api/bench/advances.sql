-- السلفة مفتوحة لكل تاجر: سنة من السلف المسددة، وواحد من كل خمسة تجار يسدد الآن
insert into company_limits (kind, amount, set_by, set_by_name)
select 'advances', 10000000000, id, full_name from users where role = 'hq_admin' limit 1;
insert into advance_terms (merchant_id, ceiling) select id, 3000000 from merchants;
create temp table bench_lenders as
select b.branch_id, min(id::text) filter (where role = 'branch_manager')::uuid as manager,
  min(id::text) filter (where role = 'accountant')::uuid as cashier,
  (select id from users where role = 'hq_admin' limit 1) as company
from users b where branch_id is not null group by b.branch_id;

insert into advances (merchant_id, merchant_name, branch_id, status, amount, repaid, requested_by,
  requested_by_name, request_note, created_at, decided_by, decided_by_name, paid_at, paid_by,
  paid_by_name, receiver_name, paper, full_from, checked_at, ended_at)
select m.id, m.name, m.branch_id, case when is_open then 'open' else 'repaid' end, 200000,
  case when is_open then 0 else 200000 end, l.manager, 'مدير', 'لقياس السرعة', at, l.company, 'إدارة',
  at, l.cashier, 'محاسب', 'تاجر', 'ق-1', at + interval '30 days', at,
  case when not is_open then at + interval '15 days' end
from merchants m join bench_lenders l using (branch_id), generate_series(0, 12) g,
  lateral (select g = 0 as is_open, now() - interval '1 day' - g * interval '28 days' as at) o
where l.manager is not null and l.cashier is not null and (g > 0 or m.id % 5 = 0);
insert into advance_events (advance_id, created_at, kind, actor_id, actor_name, amount)
select a.id, a.created_at, e.kind, a.requested_by, a.requested_by_name, a.amount
from advances a, (values ('requested'), ('approve'), ('pay')) e (kind);
analyze advances, advance_events;
select count(post_entry('advance_paid', a.paid_at, a.branch_id, null, null, null, 'قياس', null,
  jsonb_build_array(jsonb_build_object('kind', 'merchant_advance', 'merchant_id', a.merchant_id, 'amount', a.amount),
    jsonb_build_object('kind', 'bank', 'amount', -a.amount))))
from advances a where a.status = 'open';
