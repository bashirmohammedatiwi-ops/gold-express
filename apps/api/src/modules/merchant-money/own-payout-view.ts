/** دفعة التاجر وأسطرها كما يراها من له صلاحية المال في فريقه */
import {
  memberCan,
  OWN_PAYOUT_REFUSALS,
  type OwnDue,
  type OwnPayout,
  type OwnShipment,
} from "@dahab/shared";
import { and, desc, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, payouts } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { accountOf, IS_SHOWN } from "../payouts/balances.ts";
import type { PayoutRow } from "../payouts/payout-rules.ts";
import { duesWhere } from "../payouts/payout-view.ts";

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

/** لم نوافق بعد، أو أوقفناه حتى يؤكده صاحب الحساب. وما أعددناه نحن لا يلغيه */
export function mayCancel(member: Member, row: PayoutRow): boolean {
  const isHis = memberCan(member, "account.own") || row.askedByMember === member.id;
  // owner_by لا يبقى على ما انتهى، وتمنعه القاعدة
  const isEarly = row.status === "requested" || row.status === "reviewed" || row.ownerBy !== null;
  return row.askedByMember !== null && isHis && isEarly;
}
export const mayConfirm = (member: Member, row: PayoutRow): boolean =>
  row.ownerBy !== null && memberCan(member, "account.own");

const toOwnPayout = (member: Member, row: PayoutRow, cash: number, fee: number): OwnPayout => ({
  id: row.id,
  status: row.status,
  method: row.method,
  amount: row.amount,
  lineCount: row.lineCount,
  cash,
  fee,
  at: row.createdAt.toISOString(),
  replyBy: row.status === "requested" || row.status === "reviewed" ? iso(row.dueAt) : null,
  paidAt: iso(row.paidAt),
  askedByName: row.askedByMember === null ? null : row.preparedByName,
  receiverName: row.receiverName,
  reason: reasonOf(row),
  ownerBy: iso(row.ownerBy),
  mayCancel: mayCancel(member, row),
  mayConfirm: mayConfirm(member, row),
});
/** ملاحظة الدفعة الجارية، وما كُتب عن قضية، بين موظفينا */
function reasonOf({ status, refusal, note }: PayoutRow): string | null {
  if (refusal === "fraud_case") return OWN_PAYOUT_REFUSALS[refusal];
  const isEnded = status === "rejected" || status === "cancelled";
  const said = [refusal && OWN_PAYOUT_REFUSALS[refusal], isEnded && note].filter(Boolean);
  return said.join(": ") || null;
}

/** يقرأ الدفعات باسم الموظف، فتمنع القاعدة غيره. ومجموع أسطرها بصلاحية النظام */
export async function readOwnPayouts(
  tx: Tx,
  member: Member,
  where: SQL | undefined,
  limit: number,
): Promise<OwnPayout[]> {
  const rows = await tx
    .select()
    .from(payouts)
    .where(and(eq(payouts.merchantId, member.merchantId), where))
    .orderBy(desc(payouts.id))
    .limit(limit);
  const sums = await sumsOfLines(
    tx,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => {
    const { cash = 0, fee = 0 } = sums.get(row.id) ?? {};
    return toOwnPayout(member, row, cash, fee);
  });
}

async function sumsOfLines(tx: Tx, ids: number[]) {
  const sum = (column: typeof merchantDues.cash | typeof merchantDues.fee) =>
    sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);
  const rows = await elevated(tx, () =>
    tx
      .select({
        payoutId: merchantDues.payoutId,
        cash: sum(merchantDues.cash),
        fee: sum(merchantDues.fee),
      })
      .from(merchantDues)
      .where(sql`${merchantDues.payoutId} = any (${sql.param(ids)}::int[])`)
      .groupBy(merchantDues.payoutId),
  );
  return new Map(rows.map(({ payoutId, ...rest }) => [payoutId, rest]));
}

/** أين مال شحنة وصلت. من يستلم شريكه ماله لا يُقال له «جاهز لك» */
export async function dueOfShipment(
  tx: Tx,
  member: Member,
  shipmentId: number,
): Promise<OwnShipment["due"]> {
  if (!memberCan(member, "money.use")) return null;
  const { merchantId } = member;
  const where = and(
    IS_SHOWN,
    eq(merchantDues.shipmentId, shipmentId),
    eq(merchantDues.merchantId, merchantId),
    eq(merchantDues.kind, "delivery"),
    or(isNull(merchantDues.payeeId), eq(merchantDues.payeeId, merchantId)),
  );
  const [due] = await elevated(tx, () => duesWhere(tx, false, where, { limit: 1 }));
  return due ? { place: due.place, payoutId: due.payoutId } : null;
}

/** اسم الزبون ورقم شحنته فقط. المحاسب لا يرى هاتفاً ولا عنواناً */
export async function readOwnDues(
  tx: Tx,
  { merchantId }: Member,
  where: SQL | undefined,
  page: { limit: number; before?: number | undefined },
): Promise<OwnDue[]> {
  const mine = and(await accountOf(tx, merchantId), where);
  const dues = await elevated(tx, () => duesWhere(tx, false, mine, page));
  return dues.map(({ isEarly: _, payoutId: __, cash, amount, ...due }) => ({
    ...due,
    cash: cash ?? 0,
    amount: amount ?? 0,
  }));
}
