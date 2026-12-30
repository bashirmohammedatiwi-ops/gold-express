/**
 * ما يمنع إغلاق فرع: عهدة أو مال أو عمل لا يكمله أحد بعد خروج موظفيه.
 * كله يُقرأ بصلاحية النظام: ما لا يراه من يغلق يمنع الإغلاق أيضاً.
 */
import {
  type BranchClosing,
  CASE_KIND_LABELS,
  type CaseKind,
  CLOSING_REASON_CODES,
  CLOSING_REASONS,
  type ClosingItem,
  type ClosingReason,
  counted,
  LISTED_REASONS,
  type ListedReason,
  PAYOUT_STATUS_LABELS,
  type PayoutStatus,
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
  TRIP_STATUS_LABELS,
  type TransferKind,
  type TransferStatus,
  type TripStatus,
} from "@dahab/shared";
import { and, eq, ne, or, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, merchants, shipments, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE } from "../../lib/page.ts";
import { branchesInScope, IS_OPEN } from "../../lib/scope.ts";

/** سطر من كل قائمة. note وother رموز تُكتب كلاماً في describe */
interface Row extends Record<string, unknown> {
  key: string;
  title: string;
  note: string | null;
  other: string | null;
  n: number;
  amount: string | null;
}

/**
 * التاجر الذي يُدفع له من صندوق هذا الفرع، ومنه من يستلم عن غيره. ومن عليه لنا لا يمنع: دينه يبقى في حسابه.
 * القضية الخاصة تُعد وتُفتح لمن يحق له، ولا يُكتب نوعها هنا.
 */
const LISTS: Record<
  ListedReason,
  { rows: (branchId: number) => SQL; describe: (row: Row) => string }
> = {
  trips: {
    rows: (id) => sql`select t.id::text as key, 'رحلة ' || t.id as title, t.status as note,
        b.name as other, 0 as n, null::bigint as amount
      from trips t join branches b on b.id = t.to_branch_id
      where t.status in ('loading', 'on_road', 'arrived')
        and (t.from_branch_id = ${id} or t.to_branch_id = ${id})`,
    describe: ({ note, other }) => `إلى ${other}، ${TRIP_STATUS_LABELS[note as TripStatus]}`,
  },
  courier_shipments: {
    rows: (id) => sql`select u.id::text as key, u.full_name as title, null as note, null as other,
        count(*)::int as n, null::bigint as amount
      from users u join shipments s on s.holder_user_id = u.id
      where u.branch_id = ${id} group by u.id, u.full_name`,
    describe: ({ n }) => `معه ${counted(n, "shipment")}`,
  },
  courier_cash: {
    rows: (id) => sql`select u.id::text as key, u.full_name as title, null as note, null as other,
        0 as n, a.balance as amount
      from users u join accounts a on a.user_id = u.id and a.kind = 'courier_cash'
      where u.branch_id = ${id} and a.balance <> 0`,
    describe: () => "لم يُعدّ نقده",
  },
  transfers: {
    rows: (id) => sql`select t.id::text as key, t.kind as title, t.status as note,
        coalesce(t.sender_name, t.approved_by_name) as other, 0 as n, null::bigint as amount
      from cash_transfers t
      where t.branch_id = ${id} and t.status in ('approved', 'counted', 'sent')`,
    describe: ({ note, other }) =>
      [TRANSFER_STATUS_LABELS[note as TransferStatus], other].filter(Boolean).join("، "),
  },
  payouts: {
    rows: (id) => sql`select p.id::text as key, p.merchant_name as title, p.status as note,
        null as other, 0 as n, p.amount as amount
      from payouts p
      where p.branch_id = ${id} and p.status in ('requested', 'reviewed', 'approved', 'out')`,
    describe: ({ note }) => PAYOUT_STATUS_LABELS[note as PayoutStatus],
  },
  boxes: {
    rows: (id) => sql`select a.id::text as key, coalesce(u.full_name, 'بلا صاحب') as title,
        a.kind as note, null as other, 0 as n, a.balance as amount
      from accounts a left join users u on u.id = a.user_id
      where a.branch_id = ${id} and a.kind in ('cash_box', 'old_cash') and a.balance <> 0`,
    describe: ({ note }) => (note === "old_cash" ? "نقد من النظام القديم" : "في صندوقه نقد"),
  },
  merchants: {
    rows: (id) => sql`select m.id::text as key, m.name as title, null as note, null as other,
        count(distinct d.shipment_id)::int as n, sum(d.amount)::bigint as amount
      from merchants m cross join lateral (
          select own.shipment_id, own.amount from merchant_dues own
            where own.merchant_id = m.id and own.payee_id is null
              and own.paid_at is null and own.void_at is null
          union all
          select partner.shipment_id, partner.amount from merchant_dues partner
            where partner.payee_id = m.id and partner.paid_at is null and partner.void_at is null) d
      where m.branch_id = ${id} group by m.id, m.name having sum(d.amount) > 0`,
    describe: ({ n }) => (n === 0 ? "رصيد لم يُدفع" : `من ${counted(n, "shipment", "object")}`),
  },
  cases: {
    rows: (
      id,
    ) => sql`select c.id::text as key, case when c.is_private then '' else c.kind end as title,
        c.owner_name as note,
        s.number as other, 0 as n, null::bigint as amount
      from cases c left join shipments s on s.id = c.shipment_id
      where c.closed_at is null and (c.branch_id = ${id} or c.other_branch_id = ${id})`,
    describe: ({ note, other }) =>
      [other && `الشحنة ${other}`, note ? `عند ${note}` : "لم يأخذها أحد"]
        .filter(Boolean)
        .join("، "),
  },
};
const TITLES: Partial<Record<ListedReason, (row: Row) => string>> = {
  payouts: ({ title, key }) => `دفعة ${key} لتاجر: ${title}`,
  transfers: ({ title, key }) => `${TRANSFER_KIND_LABELS[title as TransferKind]} رقم ${key}`,
  cases: ({ title, key }) =>
    title === "" ? `قضية خاصة ${key}` : `${CASE_KIND_LABELS[title as CaseKind]}، القضية ${key}`,
};

/** ما تعرضه قائمة الشحنات بالفلاتر نفسها: «فرع كذا» مفتوحة، ثم «موجودة الآن في فرع كذا» */
async function openShipments(tx: Tx, id: number): Promise<{ own: number; here: number }> {
  const isOwn = or(eq(shipments.originBranchId, id), eq(shipments.destinationBranchId, id));
  const own = await tx.$count(shipments, and(IS_OPEN, isOwn));
  const isHere = and(IS_OPEN, eq(shipments.currentBranchId, id));
  const [guest] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(
      and(
        isHere,
        ne(shipments.originBranchId, id),
        sql`${shipments.destinationBranchId} is distinct from ${id}`,
      ),
    )
    .limit(1);
  // كل ما عنده من شحناته هو، فقد عُدّ في السطر الأول
  return { own, here: guest ? await tx.$count(shipments, isHere) : 0 };
}

type Reasons = BranchClosing["reasons"];
/** داخل المعاملة نفسها التي تغلقه، فلا يدخله شيء بين العدّ والإغلاق */
export const closingReasons = (tx: Tx, branchId: number): Promise<Reasons> =>
  elevated(tx, async () => {
    const { own, here } = await openShipments(tx, branchId);
    const counts: Reasons = [
      { reason: "shipments", count: own, amount: null },
      { reason: "passing", count: here, amount: null },
    ];
    for (const reason of LISTED_REASONS) {
      const { rows } = await tx.execute<{ count: number; amount: string | null }>(
        sql`select count(*)::int as count, sum(amount)::text as amount
          from (${LISTS[reason].rows(branchId)}) listed`,
      );
      const { count, amount } = onlyRow(rows);
      counts.push({ reason, count, amount: amount === null ? null : Number(amount) });
    }
    return counts
      .filter(({ count }) => count > 0)
      .toSorted(
        (a, b) => CLOSING_REASON_CODES.indexOf(a.reason) - CLOSING_REASON_CODES.indexOf(b.reason),
      );
  });

const describe = ({ reason, count }: { reason: ClosingReason; count: number }) =>
  `${CLOSING_REASONS[reason].label}: ${count}`;

export async function assertNothingLeft(tx: Tx, branchId: number): Promise<void> {
  const reasons = await closingReasons(tx, branchId);
  if (reasons.length === 0) return;
  throw new AppError(
    409,
    "branch_not_empty",
    `لا يُغلق الفرع قبل أن ينتهي ما فيه. ${reasons.map(describe).join("، ")}`,
  );
}

export class BranchClosingService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  read(actor: Actor, branchId: number): Promise<BranchClosing> {
    return this.#db.asActor(actor, async (tx) => {
      const { isActive } = await branchOf(tx, actor, branchId);
      const reasons = await closingReasons(tx, branchId);
      const hidden = countsCash(actor);
      return {
        isActive,
        reasons: reasons.map((one) => ({ ...one, amount: hidden ? null : one.amount })),
        staff: await tx.$count(users, and(eq(users.branchId, branchId), users.isActive)),
        merchants: await tx.$count(
          merchants,
          and(eq(merchants.branchId, branchId), merchants.isActive),
        ),
      };
    });
  }

  /** الأكبر مبلغاً أو عدداً أولاً */
  items(
    actor: Actor,
    branchId: number,
    { reason, page }: { reason: ListedReason; page: number },
    size = PAGE,
  ): Promise<{ items: ClosingItem[]; count: number }> {
    return this.#db.asActor(actor, async (tx) => {
      await branchOf(tx, actor, branchId);
      const { rows: listOf, describe: detailOf } = LISTS[reason];
      const { rows } = await elevated(tx, () =>
        tx.execute<Row & { count: number }>(
          sql`select *, (count(*) over ())::int as count from (${listOf(branchId)}) listed
            order by amount desc nulls last, n desc, title, key
            limit ${size} offset ${(page - 1) * size}`,
        ),
      );
      const hidden = countsCash(actor);
      return {
        count: rows[0]?.count ?? 0,
        items: rows.map((row) => ({
          key: row.key,
          title: TITLES[reason]?.(row) ?? row.title,
          detail: detailOf(row),
          amount: hidden || row.amount === null ? null : Number(row.amount),
        })),
      };
    });
  }
}

async function branchOf(tx: Tx, actor: Actor, id: number) {
  const [branch] = await tx
    .select()
    .from(branches)
    .where(and(eq(branches.id, id), branchesInScope(actor)));
  if (!branch) throw notFound("الفرع");
  return branch;
}
