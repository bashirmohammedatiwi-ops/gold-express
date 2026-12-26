-- سنة من المتابعة والقضايا والتذاكر والتغييرات على شحنات موجودة. المفتوح منها ما في يومي عمل
create temp table bench_staff as
select branch_id, min(id::text) filter (where role = 'support')::uuid as support,
  min(id::text) filter (where role = 'branch_manager')::uuid as manager,
  min(id::text) filter (where role = 'courier')::uuid as courier
from users where branch_id is not null group by branch_id;
create temp table bench_picked as
select row_number() over () as n, s.id, s.current_branch_id as branch_id, s.merchant_id,
  s.recipient_phone as phone, now() - random() * interval '365 days' as at
from shipments s where s.id % 2 = 0;
create index on bench_picked (n);
analyze bench_picked;

insert into cases (kind, shipment_id, branch_id, merchant_id, held_by_id, held_by_name, value, note,
  opened_by, opened_by_name, created_at, stage, owner_id, owner_name, due_at, closed_at, closed_by, outcome)
select (array['overcharged', 'damaged_at_door', 'denied_delivery', 'no_movement', 'late_return'])[1 + p.n % 5],
  p.id, p.branch_id, p.merchant_id, s.courier, 'مندوب', 50000, 'قضية لقياس السرعة', s.support, 'متابعة',
  at, case when is_open then 'investigating' else 'closed' end, s.support, 'متابعة',
  at + interval '24 hours', case when not is_open then at + interval '20 hours' end,
  case when not is_open then s.manager end, case when not is_open then 'solved' end
from bench_picked p join bench_staff s using (branch_id),
  lateral (select at > now() - interval '2 days') o (is_open)
where p.n <= 500000;
insert into case_events (case_id, kind, actor_id, actor_name, note, created_at)
select c.id, e.kind, c.opened_by, c.opened_by_name, 'حدث في القضية', c.created_at
from cases c, (values ('opened'), ('note'), ('closed')) e (kind);

-- تعويض لكل تالفة: ما في آخر أسبوع ينتظر جواب تاجره، وما قبله مدفوع
insert into compensations (case_id, shipment_id, merchant_id, merchant_name, branch_id, status, reason,
  basis, amount, paid_amount, note, proposed_by_name, created_at, needed_scope, needed_people,
  approved_at, pay_by, paid_at, ended_at)
select c.id, c.shipment_id, c.merchant_id, m.name, c.branch_id,
  case when is_recent then 'approved' else 'paid' end, 'partial', 'invoice', 50000,
  case when is_recent then 0 else 50000 end, 'فاتورة الشراء', 'متابعة', c.created_at, 'branch', 1,
  c.created_at, c.created_at + interval '7 days', case when not is_recent then c.created_at end,
  case when not is_recent then c.created_at end
from cases c join merchants m on m.id = c.merchant_id,
  lateral (select c.created_at > now() - interval '7 days') o (is_recent)
where c.kind = 'damaged_at_door';
insert into compensation_steps (compensation_id, step, round, amount, actor_name, note, created_at)
select c.id, s.step, 0, 50000, 'مدير', 'التلف حدث عندنا', c.created_at
from compensations c, (values ('propose'), ('approve')) s (step);

insert into follow_ups (shipment_id, branch_id, kind, rank, party, created_at, closed_at, outcome)
select id, branch_id, 'no_answer', 3, 'customer', at,
  case when at <= now() - interval '1 day' then at + interval '3 hours' end,
  case when at <= now() - interval '1 day' then 'date' end
from bench_picked;
insert into follow_up_calls (follow_up_id, shipment_id, branch_id, party, result, date, actor_id, actor_name, created_at)
select f.id, f.shipment_id, f.branch_id, 'customer', 'date_set', (f.closed_at + interval '1 day')::date,
  s.support, 'متابعة', f.closed_at
from follow_ups f join bench_staff s using (branch_id) where f.closed_at is not null;

insert into tickets (request_id, channel, asker, asker_name, phone, topic, priority, text, shipment_id,
  merchant_id, branch_id, status, owner_id, owner_name, due_at, opened_by, opened_by_name, created_at,
  closed_at, outcome, rating)
select gen_random_uuid(), 'phone', 'merchant', 'تاجر', p.phone, (array['where_is', 'statement', 'change'])[1 + p.n % 3],
  (array['normal', 'normal', 'high', 'urgent'])[1 + p.n % 4], 'أين وصلت الشحنة؟', p.id, p.merchant_id,
  p.branch_id, case when is_open then 'open' else 'closed' end, case when p.n % 2 = 0 then s.support end,
  case when p.n % 2 = 0 then 'متابعة' end, at + interval '4 hours', s.support, 'متابعة', at,
  case when not is_open then at + interval '5 hours' end, case when not is_open then 'confirmed' end,
  case when not is_open and p.n % 50 = 0 then 'bad' when not is_open then 'good' end
from bench_picked p join bench_staff s using (branch_id),
  lateral (select at > now() - interval '2 days') o (is_open)
where p.n <= 1000000;
insert into ticket_events (ticket_id, kind, actor_id, actor_name, note, created_at)
select t.id, e.kind, t.opened_by, t.opened_by_name, 'رد على التذكرة', t.created_at
from tickets t, (values ('opened'), ('take'), ('solve')) e (kind);

insert into shipment_changes (request_id, shipment_id, kind, asker, before, after, status, asked_by,
  asked_by_name, created_at, place, branch_id, due_at, answered_at)
select gen_random_uuid(), p.id, 'note', 'merchant', null, 'اتصل قبل الوصول',
  case when is_open then 'waiting' else 'seen' end, s.support, 'متابعة', at, 'store', p.branch_id,
  at + interval '30 minutes', case when not is_open then at + interval '20 minutes' end
from bench_picked p join bench_staff s using (branch_id),
  lateral (select at > now() - interval '1 day') o (is_open)
where p.n <= 1000000;
