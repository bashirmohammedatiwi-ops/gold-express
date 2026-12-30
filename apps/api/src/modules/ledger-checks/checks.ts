/**
 * بنود الفحص المالي. كل بند استعلام يرجع ما فيه خلل فقط: اسمه، وما يجب أن يكون، وما هو فعلاً.
 * كل استعلام يقرأ لحظة واحدة، فلا تظهر حركة تُكتب الآن كأنها خلل.
 */
import { isoDayOf, type LedgerCheckCode } from "@dahab/shared";
import { type SQL, sql } from "drizzle-orm";
import { startOf } from "../../lib/today.ts";

/** اسم صاحب الحساب كما يعرفه القارئ. لاستعلام فيه الحسابات باسم a */
const OWNER = sql`coalesce(
  (select full_name from users where id = a.user_id),
  (select name from merchants where id = a.merchant_id),
  (select name from branches where id = a.branch_id), 'الإدارة العامة')`;

/** أول قيد بعد آخر فحص ناجح لكل حساب. الدفتر مقسم بالشهر، فالتاريخ يحصر ما يُقرأ */
const movesSince = (since: Date) => sql`
  select l.account_id, sum(l.amount) as amount, max(l.entry_id) as last_entry_id
  from ledger_lines l left join account_checkpoints c on c.account_id = l.account_id
  where l.at >= ${since.toISOString()} and l.entry_id > coalesce(c.last_entry_id, 0)
  group by l.account_id`;

const owners = {
  user: {
    parts: sql`null, s.owner, null`,
    label: sql`(select full_name from users where id = s.owner)`,
  },
  merchant: {
    parts: sql`null, null, s.owner`,
    label: sql`(select name from merchants where id = s.owner)`,
  },
  branch: {
    parts: sql`s.owner, null, null`,
    label: sql`(select name from branches where id = s.owner)`,
  },
};

/**
 * إذا غاب القيد الأول فلا حساب لصاحبه بعد. نطابق من الطرفين بمفتاح القيد نفسه
 * حتى لا يغطّي رصيد حساب آخر النقص، ويبقى للإدارة حسابها وإن لم يكن لها فرع.
 */
const explained = (kind: string, owner: keyof typeof owners, sums: SQL) => sql`
  select coalesce(${owners[owner].label}, ${OWNER}) as label,
    coalesce(s.amount, 0) as expected, coalesce(a.balance, 0) as actual
  from (select * from accounts where kind = ${kind}) a
  full join (${sums}) s on a.owner_key = account_key(${kind}, ${owners[owner].parts})
  where coalesce(a.balance, 0) <> coalesce(s.amount, 0)`;

/**
 * رقمان يجب أن يتفقا لكل حساب، من مصدرين. rows فيها account_id وexpected وactual، وفي كل صف واحد منهما.
 * ما يُقرأ أيام كاملة، فلا يُقارن يوم بنصفه
 */
const agree = (rows: SQL) => sql`
  select ${OWNER} as label, s.expected, s.actual
  from (
    select account_id, sum(expected) as expected, sum(actual) as actual
    from (${rows}) both_sides group by account_id, period
    having sum(expected) is distinct from sum(actual)
  ) s join accounts a on a.id = s.account_id`;
const daySums = (from: string) => sql`
  ${agree(sql`
    select id as account_id, 0 as period, balance as expected, 0 as actual from accounts
    union all select account_id, 0, 0, amount from ledger_months`)}
  union all
  ${agree(sql`
    select account_id, date_trunc('month', day)::date as period, amount as expected, 0 as actual
    from ledger_days where day >= date_trunc('month', ${from}::date)
    union all select account_id, month, 0, amount from ledger_months
    where month >= date_trunc('month', ${from}::date)`)}
  union all
  ${agree(sql`
    select account_id, (at at time zone 'Asia/Baghdad')::date as period, amount as expected, 0 as actual
    from ledger_lines where at >= ${startOf(from)}
    union all select account_id, day, 0, amount from ledger_days where day >= ${from}`)}`;
/** الأيام أمام حساباتها، ثم الأسطر التي تُفتح إلى الشحنات أمام الأيام */
const profitSums = (from: string) => sql`
  ${agree(sql`
    select id as account_id, 0 as period, -balance as expected, 0 as actual
    from accounts where is_profit(kind)
    union all select account_id, 0, 0, amount from profit_days`)}
  union all
  ${agree(sql`
    select d.account_id, d.day as period, -d.amount as expected, 0 as actual
    from ledger_days d join accounts p on p.id = d.account_id and is_profit(p.kind)
    where d.day >= ${from}
    union all select account_id, day, 0, amount from profit_days where day >= ${from}`)}
  union all
  select coalesce(b.name, 'الإدارة العامة'), s.expected, s.actual
  from (
    select branch_id, sum(expected) as expected, sum(actual) as actual from (
      select branch_id, governorate, day, amount as expected, 0 as actual
      from profit_days where day >= ${from}
      union all
      select branch_id, governorate, (at at time zone 'Asia/Baghdad')::date, 0,
        coalesce(fees, 0) - coalesce(couriers, 0) - coalesce(carriers, 0) - coalesce(partners, 0)
          - coalesce(compensations, 0) - coalesce(losses, 0) - coalesce(expenses, 0)
      from profit_lines where at >= ${startOf(from)}
    ) both_sides group by branch_id, governorate, day having sum(expected) <> sum(actual)
  ) s left join branches b on b.id = s.branch_id`;

// مثل deliveryStands، يبقى حق صُرف قبل الإلغاء في السجل ويعكسه سطر لاحق.
// لا نأخذ آخر تسليم وحده، فقد يكون عندنا تسليمان بلا إلغاء بينهما.
const liveDelivery = sql`d.kind = 'delivery' and d.void_at is null and not exists (
  select from merchant_dues r where r.shipment_id = d.shipment_id
    and r.kind in ('delivery_undone', 'delivery_cancelled') and r.id > d.id
)`;
const expectedDeliveries = sql`(s.status in ('delivered', 'partially_delivered'))::int`;

export const checksSince = (since: Date): Record<LedgerCheckCode, SQL> => ({
  zero_sum: sql`
    select 'الدفتر' as label, 0 as expected, sum(balance) as actual
    from accounts having sum(balance) <> 0`,
  account_moves: sql`
    select ${OWNER} as label, coalesce(c.balance, 0) + coalesce(m.amount, 0) as expected,
      a.balance as actual
    from accounts a left join account_checkpoints c on c.account_id = a.id
      left join (${movesSince(since)}) m on m.account_id = a.id
    where a.balance <> coalesce(c.balance, 0) + coalesce(m.amount, 0)`,
  day_sums: daySums(isoDayOf(since)),
  profit_sums: profitSums(isoDayOf(since)),
  courier_cash: explained(
    "courier_cash",
    "user",
    sql`select courier_id as owner, sum(cash) as amount from merchant_dues
      where cash_at is null and void_at is null and courier_id is not null group by courier_id`,
  ),
  commissions: sql`
    select ${OWNER} as label, 0 as expected, a.balance as actual
    from accounts a where a.kind = 'courier_commission' and a.balance > 0`,
  merchant_dues: explained(
    "merchant_due",
    "merchant",
    sql`select merchant_id as owner, -sum(amount) as amount from merchant_dues
      where paid_at is null and void_at is null group by merchant_id`,
  ),
  // للشحنات التي تغيّرت نراجع المصروف أيضاً. للأقدم نحتفظ بفحص كل حق مفتوح.
  one_delivery: sql`
    select s.number as label, ${expectedDeliveries} as expected, count(d.id) as actual
    from shipments s left join merchant_dues d on d.shipment_id = s.id and ${liveDelivery}
    where s.status_changed_at >= ${since.toISOString()}
    group by s.id having count(d.id) <> ${expectedDeliveries}
    union all
    select s.number, 0, count(*) from merchant_dues d join shipments s on s.id = d.shipment_id
    where d.paid_at is null and ${liveDelivery} and s.status_changed_at < ${since.toISOString()}
      and s.status not in ('delivered', 'partially_delivered')
    group by s.id`,
  payout_lines: sql`
    select 'دفعة رقم ' || p.id as label, coalesce(d.amount, 0) as expected, p.amount as actual
    from payouts p left join lateral (
      select sum(amount) as amount from merchant_dues where payout_id = p.id
    ) d on true
    where p.status not in ('cancelled', 'rejected')
      and (p.ended_at is null or p.ended_at >= ${since.toISOString()})
      and p.amount <> coalesce(d.amount, 0)`,
  early_pay: sql`
    select m.name as label, coalesce(e.ceiling, 0) as expected, d.amount as actual
    from (
      select merchant_id, sum(amount) as amount, bool_and(is_proven) as is_proven
      from merchant_dues
      where cash_at is null and void_at is null and payout_id is not null group by merchant_id
    ) d
    join merchants m on m.id = d.merchant_id
    -- السقف قد ينزل بعد الدفع، فيُقاس بأعلى ما وافقت عليه الإدارة
    left join (
      select merchant_id, max(ceiling) as ceiling from early_pays
      where status in ('active', 'ended') group by merchant_id
    ) e on e.merchant_id = d.merchant_id
    where not d.is_proven or d.amount > coalesce(e.ceiling, 0)`,
  // أكبر حد وُضع يوماً، لأن إنزاله لا يمس ما صُرف قبله
  advances: sql`
    ${explained(
      "merchant_advance",
      "merchant",
      sql`select merchant_id as owner, sum(amount - repaid - written_off) as amount from advances
        where status = 'open' group by merchant_id`,
    )}
    union all
    select 'الشركة كلها', l.most, o.amount
    from (select coalesce(sum(amount - repaid - written_off), 0) as amount
        from advances where status = 'open') o,
      (select coalesce(max(amount), 0) as most from company_limits where kind = 'advances') l
    where o.amount > l.most`,
  differences: explained(
    "difference",
    "user",
    sql`select held_by_id as owner, sum(value) as amount from cases
      where kind = 'cash_shortage' and closed_at is null group by held_by_id`,
  ),
  employee_debts: explained(
    "employee_debt",
    "user",
    sql`select user_id as owner, sum(amount - relieved - paid) as amount from charges
      where owed_at is not null group by user_id`,
  ),
  deposits: explained(
    "customer_deposit",
    "branch",
    sql`select branch_id as owner, -sum(value) as amount from cases
      where kind = 'cash_surplus' and closed_at is null group by branch_id`,
  ),
  // فرع عُوّض عن شحنته ولم يتحرك حسابه لا صف له في الحسابات، فيُبدأ من التعويضات
  compensations: sql`
    select b.name as label, coalesce(c.amount, 0) as expected, coalesce(a.balance, 0) as actual
    from (
      select branch_id, sum(paid_amount) as amount from compensations
      where status <> 'taken_back' and reason not in ('delay', 'fee') group by branch_id
    ) c
    full join (
      select branch_id, balance from accounts where kind = 'compensation_expense'
    ) a on a.branch_id = c.branch_id
    join branches b on b.id = coalesce(a.branch_id, c.branch_id)
    where coalesce(c.amount, 0) <> coalesce(a.balance, 0)`,
  in_transit: explained(
    "cash_in_transit",
    "user",
    sql`select owner, sum(amount) as amount from (
        select sender_id as owner, sent as amount from cash_transfers where status = 'sent'
        union all
        select carrier_id, amount from payouts where status = 'out'
      ) moving group by owner`,
  ),
  // لا يُكتب في هذا الحساب إلا من دفعة النقل، وما صُحح بعدها بموافقة
  openings: explained(
    "opening_balance",
    "branch",
    sql`select owner, sum(amount) as amount from (
        select branch_id as owner, -balance as amount from openings where status = 'approved'
        union all
        select branch_id, -change from opening_moves where status = 'done'
      ) entered group by owner`,
  ),
  carriers: explained(
    "carrier_due",
    "merchant",
    sql`select carrier_id as owner, sum(amount) as amount from carrier_lines
      where settlement_id is null and void_at is null group by carrier_id`,
  ),
  // بعد الجرد يساوي الصندوق ما عُدّ، وقيد الفرق داخل في آخر قيده
  boxes: sql`
    select ${OWNER} as label, c.counted + coalesce(m.amount, 0) as expected, a.balance as actual
    from accounts a
    join lateral (
      select counted, last_entry_id from box_checks
      where owner_id = a.user_id and branch_id is not distinct from a.branch_id
        and closed_at is not null and undone_at is null
      order by id desc limit 1
    ) c on true
    left join lateral (
      select sum(amount) as amount from ledger_lines
      where account_id = a.id and entry_id > c.last_entry_id
    ) m on true
    where a.kind = 'cash_box' and a.balance <> c.counted + coalesce(m.amount, 0)`,
});

/** الحسابات السليمة يبدأ فحصها التالي من هنا. ما فيه خلل يبقى خللاً حتى يُعرف سببه */
export const moveCheckpoints = (since: Date) => sql`
  insert into account_checkpoints (account_id, balance, last_entry_id)
  select a.id, a.balance, m.last_entry_id
  from (${movesSince(since)}) m join accounts a on a.id = m.account_id
    left join account_checkpoints c on c.account_id = a.id
  where a.balance = coalesce(c.balance, 0) + m.amount
  on conflict (account_id) do update
    set balance = excluded.balance, last_entry_id = excluded.last_entry_id`;
