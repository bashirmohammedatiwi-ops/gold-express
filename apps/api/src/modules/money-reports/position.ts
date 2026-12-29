/**
 * الموقف المالي: أين مال الشركة في آخر يوم يُختار. رصيد كل حساب يومها هو رصيده الآن ناقص ما تحرك بعده،
 * فما وصل متأخراً بتاريخ ذلك اليوم داخل فيه. للإدارة العامة وحدها.
 */
import {
  ACCOUNTS,
  type AccountKind,
  addDays,
  formatDate,
  isoDayOf,
  POSITION_ITEM_CODES,
  POSITION_ITEMS,
  type Position,
  type PositionAccounts,
  type PositionItem,
  type PositionSide,
  type positionAccountsQuery,
} from "@dahab/shared";
import { and, asc, desc, eq, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  accounts,
  branches,
  ledgerDays,
  ledgerMonths,
  merchants,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import { facesCouriers, receivesCash } from "../../lib/hidden-cash.ts";
import { PAGE } from "../../lib/page.ts";
import { uncountedBoxes } from "./own-box.ts";

/** بند كل حساب. اثنان لمن قد يكون لنا عليه وقد يكون له علينا: الأول إذا كان لنا */
const ITEM_OF: Record<AccountKind, PositionItem | readonly [PositionItem, PositionItem]> = {
  cash_box: "branch_boxes",
  old_cash: "branch_boxes",
  bank: "bank",
  courier_cash: "couriers",
  cash_in_transit: "on_the_way",
  carrier_due: ["carriers_owe", "carriers_due"],
  merchant_advance: "advances",
  merchant_due: ["merchants_owe", "merchants_due"],
  employee_debt: "employees_owe",
  difference: "differences",
  courier_commission: "commissions",
  customer_deposit: "deposits",
  opening_balance: "openings",
  fee_revenue: "profit",
  commission_expense: "profit",
  carrier_expense: "profit",
  partner_expense: "profit",
  operating_expense: "profit",
  compensation_expense: "profit",
  compensation_recovery: "profit",
  difference_expense: "profit",
  bad_debt_expense: "profit",
};

/**
 * ما كان في كل حساب آخر ذلك اليوم: رصيده الآن ناقص ما تحرك بعده. الأشهر الكاملة من مجاميعها،
 * والشهر نفسه يُقرأ منه نصفه الأقصر: ما بعد اليوم، أو الشهر كله ناقص ما قبله.
 */
function balancesAt(tx: Tx, day: string) {
  const thisMonth = `${day.slice(0, 7)}-01`;
  const nextMonth = sql`(${thisMonth}::date + interval '1 month')::date`;
  const isEarly = Number(day.slice(8)) <= 15;
  const days = isEarly
    ? sql`select ${ledgerDays.accountId}, -${ledgerDays.amount} as amount from ${ledgerDays}
        where ${ledgerDays.day} between ${thisMonth} and ${day}`
    : sql`select ${ledgerDays.accountId}, ${ledgerDays.amount} from ${ledgerDays}
        where ${ledgerDays.day} > ${day} and ${ledgerDays.day} < ${nextMonth}`;
  const after = tx
    .select({
      accountId: sql<number>`account_id`.as("account_id"),
      amount: sql<number>`sum(amount)`.as("moved"),
    })
    .from(
      sql`(${days} union all
        select ${ledgerMonths.accountId}, ${ledgerMonths.amount} from ${ledgerMonths}
        where ${ledgerMonths.month} >= ${isEarly ? sql`${thisMonth}::date` : nextMonth}) moves`,
    )
    .groupBy(sql`account_id`)
    .as("after_day");
  return tx
    .select({
      id: accounts.id,
      kind: accounts.kind,
      branchId: accounts.branchId,
      userId: accounts.userId,
      merchantId: accounts.merchantId,
      balance: sql<number>`${accounts.balance} - coalesce(${after.amount}, 0)`
        .mapWith(Number)
        .as("balance_then"),
    })
    .from(accounts)
    .leftJoin(after, eq(after.accountId, accounts.id))
    .as("then_accounts");
}
type Then = ReturnType<typeof balancesAt>;

const itemOf = (then: Then): SQL<PositionItem> => sql`case
  when ${then.kind} in ('cash_box', 'old_cash') and ${then.branchId} is null then 'office_box'
  ${sql.join(
    Object.entries(ITEM_OF).map(([kind, item]) =>
      typeof item === "string"
        ? sql`when ${then.kind} = ${kind} then ${item}`
        : sql`when ${then.kind} = ${kind} then case when ${then.balance} > 0 then ${item[0]} else ${item[1]} end`,
    ),
    sql` `,
  )} end`;

/** المدين في الدفتر موجب، فما علينا وما بقي لنا يُقلب ليُقرأ */
const asRead = (item: PositionItem, sum: number): number =>
  (POSITION_ITEMS[item].side === "ours" ? sum : -sum) || 0;

export const positionOf = (db: Db, actor: Actor, chosen?: string): Promise<Position> =>
  db.asActor(actor, async (tx) => {
    const today = isoDayOf(new Date());
    const lastDay = await lastDayFor(tx, actor);
    const day = chosen ?? lastDay ?? today;
    assertSees(day, lastDay);
    const then = balancesAt(tx, day);
    const rows = await tx
      .select({
        item: itemOf(then).as("item"),
        sum: sql<number>`sum(${then.balance})`.mapWith(Number),
        count: sql<number>`(count(*) filter (where ${then.balance} <> 0))::int`,
      })
      .from(then)
      .groupBy(sql`item`);
    const items = POSITION_ITEM_CODES.map((item) => {
      const row = rows.find((one) => one.item === item);
      return { item, amount: asRead(item, row?.sum ?? 0), count: row?.count ?? 0 };
    });
    const totalOf = (side: PositionSide) =>
      items.reduce((sum, { item, amount }) => {
        return POSITION_ITEMS[item].side === side ? sum + amount : sum;
      }, 0);
    const totals = { ours: totalOf("ours"), owed: totalOf("owed"), company: totalOf("company") };
    return { day, lastDay, items, totals, difference: totals.ours - totals.owed - totals.company };
  });

/** أصحاب بند واحد، الأكبر أولاً. مجموعهم هو رقم البند */
export const positionAccounts = (
  db: Db,
  actor: Actor,
  { day, item, page }: z.output<typeof positionAccountsQuery>,
  size = PAGE,
): Promise<PositionAccounts> =>
  db.asActor(actor, async (tx) => {
    assertSees(day, await lastDayFor(tx, actor));
    const then = balancesAt(tx, day);
    const rows = await tx
      .select({
        accountId: then.id,
        kind: then.kind,
        branchId: then.branchId,
        userId: then.userId,
        merchantId: then.merchantId,
        userName: users.fullName,
        merchantName: merchants.name,
        branchName: branches.name,
        amount: then.balance,
        total: sql<number>`sum(${then.balance}) over ()`.mapWith(Number),
        count: sql<number>`(count(*) over ())::int`,
      })
      .from(then)
      .leftJoin(users, eq(users.id, then.userId))
      .leftJoin(merchants, eq(merchants.id, then.merchantId))
      .leftJoin(branches, eq(branches.id, sql`coalesce(${then.branchId}, ${users.branchId})`))
      .where(and(eq(itemOf(then), item), sql`${then.balance} <> 0`))
      .orderBy(desc(sql`abs(${then.balance})`), asc(then.id))
      .limit(size)
      .offset((page - 1) * size);
    return {
      items: rows.map(
        ({ userName, merchantName, branchName, amount, total: _, count: __, ...row }) => {
          const name = userName ?? merchantName ?? branchName ?? ACCOUNTS[row.kind].label;
          return { ...row, name, branchName, amount: asRead(item, amount) };
        },
      ),
      total: asRead(item, rows[0]?.total ?? 0),
      count: rows[0]?.count ?? 0,
    };
  });

function assertSees(day: string, lastDay: string | null): void {
  if (day > isoDayOf(new Date())) throw new AppError(422, "invalid", "هذا اليوم لم يأتِ بعد");
  if (lastDay !== null && day > lastDay) {
    throw new AppError(
      409,
      "cash_not_counted",
      `في الشركة نقد لم يُعدّ، ومن يعدّه لا يعرف كم هو قبل العدّ. آخر يوم تراه ${formatDate(lastDay)}`,
    );
  }
}

/**
 * null: يرى كل يوم. من يعدّ نقداً لا يعرف كم هو قبل العدّ، وكل بند آخر يكشفه بالطرح، فلا يظهر شيء من ذلك اليوم.
 * ومنه صندوقه هو: ما تحرك فيه بعد آخر جرد
 */
async function lastDayFor(tx: Tx, actor: Actor): Promise<string | null> {
  if (actor.scope !== "company") throw forbidden("الموقف المالي للإدارة العامة وحدها");
  if (!facesCouriers(actor) && !receivesCash(actor)) return null;
  const [{ since } = { since: null }] = await tx
    .select({
      since: sql<Date | null>`least(
        (select min(d.at) from merchant_dues d
          where d.courier_id is not null and d.cash_at is null and d.void_at is null
            and ${facesCouriers(actor)}),
        (select min(t.sent_at) from cash_transfers t
          where t.kind = 'remit' and t.status = 'sent' and ${receivesCash(actor)})
      )`.mapWith((at) => at && new Date(at)),
    })
    .from(sql`(select 1) one`);
  const own = await elevated(tx, () => uncountedBoxes(tx, actor));
  const days = [since, ...own.map((box) => box.since)].flatMap((at) => (at ? isoDayOf(at) : []));
  const [first] = days.sort();
  return first === undefined ? null : addDays(first, -1);
}
