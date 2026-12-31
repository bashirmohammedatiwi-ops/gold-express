/** ما يُسأل عنه الدفتر بعد كل خطوة، وبعد كل يوم */
import { LEDGER_CHECK_CODES } from "@dahab/shared";
import { checksSince } from "../../src/modules/ledger-checks/checks.ts";
import type { Company } from "./company.ts";
import type { Walk } from "./walk.ts";

/** ما لا يغيّره طلب مرفوض */
const WATCHED = [
  ...["accounts", "merchant_dues", "payouts", "cash_transfers", "cash_closings", "cash_counts"],
  ...["box_checks", "cases", "charges", "compensations", "expenses", "advances", "carrier_lines"],
];

/** بصمة كل ما فيه مال. ما رُفض لا يغيّرها */
export async function sealOf({ w, one }: Company): Promise<() => Promise<string>> {
  const { rows: columns } = await w.owner.query<{ name: string; kept: string }>(
    `select table_name as name, string_agg(quote_ident(column_name), ',' order by ordinal_position) as kept
     from information_schema.columns where table_schema = 'public' and table_name = any($1)
     group by table_name`,
    [WATCHED],
  );
  const seal = `select ${columns
    .map(
      ({ name, kept }) =>
        `(select md5(coalesce(string_agg((t.*)::text, ';' order by t.id), '')) from (select ${kept} from ${name}) t) as ${name}`,
    )
    .join(", ")}`;
  return async () => JSON.stringify(await one(seal));
}

/** ما في الدفتر من نقد هو ما في الأيدي، في كل مكان وحده */
export async function compareCash({ all, cash }: Walk): Promise<string[]> {
  const rows = await all<{ place: string; amount: number }>(
    `select case kind when 'cash_box' then 'box ' || coalesce(branch_id, 0) when 'courier_cash' then 'pocket'
       else 'road' end || ' ' || user_id as place, sum(balance)::int as amount
     from accounts where kind in ('cash_box', 'courier_cash', 'cash_in_transit') group by 1`,
  );
  const ledger = new Map(rows.map(({ place, amount }) => [place, amount]));
  const places = new Set([...ledger.keys(), ...cash.keys()]);
  return [...places].flatMap((place) => {
    const [here, there] = [cash.get(place) ?? 0, ledger.get(place) ?? 0];
    if (here < 0) return [`${place}: ${here} is less than nothing`];
    return here === there ? [] : [`${place}: ${here} in hand, ${there} in the ledger`];
  });
}

/** الفحوص الليلية كلها من أول الدفتر، ومعها ما لا تفحصه */
export async function compareLedger({ w, all }: Walk): Promise<string[]> {
  const checks = checksSince(new Date(0));
  const wrong: string[] = [];
  await w.db.asSystem(async (tx) => {
    for (const code of LEDGER_CHECK_CODES) {
      const { rows } = await tx.execute(checks[code]);
      if (rows.length > 0) wrong.push(`${code}: ${JSON.stringify(rows.slice(0, 3))}`);
    }
  });
  // كل شحنة سُلّمت: لتاجرها مبلغها بلا أجرتنا، مرة واحدة. وغيرها لا شيء له عنها
  const dues = await all(
    `select s.number, s.status, coalesce(d.amount, 0)::int as actual,
       case when s.status in ('delivered', 'partially_delivered') then s.cod_amount - s.fee else 0 end::int as expected
     from shipments s left join (
       select shipment_id, sum(amount) as amount from merchant_dues
       where kind in ('delivery', 'delivery_undone', 'delivery_cancelled') and (void_at is null or paid_at is not null)
       group by shipment_id
     ) d on d.shipment_id = s.id
     where s.id in (select shipment_id from merchant_dues)
       and coalesce(d.amount, 0) <> case when s.status in ('delivered', 'partially_delivered') then s.cod_amount - s.fee else 0 end`,
  );
  if (dues.length > 0) wrong.push(`dues: ${JSON.stringify(dues.slice(0, 3))}`);
  const below = await all(
    `select kind, user_id, merchant_id, balance::int from accounts where
       (kind in ('cash_box', 'courier_cash', 'cash_in_transit', 'merchant_advance') and balance < 0)
       or (kind = 'customer_deposit' and balance > 0)`,
  );
  if (below.length > 0) wrong.push(`below zero: ${JSON.stringify(below.slice(0, 3))}`);
  // كل يوم مقفل يبدأ مما انتهى إليه سابقه، وآخره ما في صناديق الفرع عند آخر قيد فيه
  const days = await all(
    `select day, sums
     from (select *, lag((sums->>'closing')::bigint, 1, 0::bigint) over (partition by branch_id order by id) as before
       from branch_closings) c
     where (sums->>'opening')::bigint <> before or (sums->>'closing')::bigint <> (
       select sum(value::bigint) from jsonb_each_text(sums) where key <> 'closing')
       or (sums->>'closing')::bigint <> (select coalesce(sum(l.amount), 0) from ledger_lines l
         join accounts a on a.id = l.account_id
         where a.kind = 'cash_box' and a.branch_id = c.branch_id and l.entry_id <= c.last_entry_id)`,
  );
  if (days.length > 0) wrong.push(`branch days: ${JSON.stringify(days.slice(0, 3))}`);
  return wrong;
}
