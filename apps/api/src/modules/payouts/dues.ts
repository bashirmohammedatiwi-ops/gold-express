/** أسطر حساب التاجر: ما وصل نقده يُحجز في دفعة، وما ظهر عليه يُخصم منها قبل أن يخرج النقد */
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { earlyDues, merchantDues, merchants, payouts } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

export const UNPAID = and(isNull(merchantDues.paidAt), isNull(merchantDues.voidAt));
/** أوقفتها قضية مفتوحة حتى تُحسم، أو رصيد قديم لم يُتفق عليه بعد */
export const IS_HELD = sql`(${merchantDues.heldByCaseId} is not null
  or ${merchantDues.waitsFor} is not null)`;
/** وصل نقدها، ولم تدخل دفعة ولم توقفها قضية */
export const IS_READY = and(
  UNPAID,
  isNotNull(merchantDues.cashAt),
  isNull(merchantDues.payoutId),
  not(IS_HELD),
);

/** لم يصل نقدها ويمكن دفعها، لأن تاجرها «عند التسليم» وتسعها بقية سقفه */
export const IS_EARLY = isNotNull(earlyDues.id);
export const WITH_EARLY = and(
  eq(earlyDues.id, merchantDues.id),
  eq(earlyDues.merchantId, merchantDues.merchantId),
);
export const IS_PAYABLE = or(IS_READY, IS_EARLY);

/** ما أخذته سلفته من هذه الشحنة ولم يخرج معها بعد. يتبعها أينما ذهبت */
export const isRepaymentFrom = (shipmentId: number) =>
  and(eq(merchantDues.shipmentId, shipmentId), eq(merchantDues.kind, "advance_repaid"), UNPAID);

/**
 * كل ما يمس مال التاجر يمر من هذا القفل أولاً، فلا يُحجز سطر مرتين ولا ينتظر أحد أحداً.
 * ومن يخرج مالهم في كشف شريكهم قفلهم واحد.
 */
export const lockMerchantMoney = (tx: Tx, merchantId: number) =>
  tx.execute(sql`select lock_merchant_money(${merchantId}::int)`);

/** لا دفعة باسمه ولا سلفة: ماله ليس بيده */
export const paidToPartner = () =>
  new AppError(409, "paid_to_partner", "مال هذا الحساب يخرج في كشف حساب آخر يستلمه عنه");

/** يُكتب مع كل سطر جديد: من يستلمه */
export const payeeOf = (merchantId: number) =>
  sql<number | null>`(select payee_id from merchants where id = ${merchantId})`;
/**
 * هو ومن يستلم عنهم. تُعرف أرقامهم أولاً، فيقرأ الاستعلام بعدها فهرس التاجر وحده: شرط
 * «له أو لمن يستلم عنهم» في الاستعلام نفسه يقرأ مال الشركة كلها.
 */
export async function membersOf(tx: Tx, merchantId: number): Promise<number[]> {
  const others = await elevated(tx, () =>
    tx.select({ id: merchants.id }).from(merchants).where(eq(merchants.payeeId, merchantId)),
  );
  return [merchantId, ...others.map(({ id }) => id)];
}
/** مصفوفة واحدة مهما كثروا، فيبقى نص الاستعلام نفسه وتُحفظ خطته */
export const isOneOf = (column: PgColumn, ids: readonly number[]) =>
  sql`${column} = any(${sql.param(ids)}::int[])`;
/** ما لم يُدفع يتبع مستلم تاجره دائماً، فأصحاب الحساب يكفون لإيجاده */
export const unpaidOf = async (tx: Tx, merchantId: number) =>
  and(isOneOf(merchantDues.merchantId, await membersOf(tx, merchantId)), UNPAID);
/** ومن استلم عنه شريكه لا يخرج له هو شيء */
const payableTo = async (tx: Tx, merchantId: number) =>
  and(
    await unpaidOf(tx, merchantId),
    or(isNull(merchantDues.payeeId), eq(merchantDues.payeeId, merchantId)),
  );

/** ما يدخل الدفعة معاً: سطر واحد، أو شحنة وما أخذته السلفة منها */
export interface ReadyLine {
  ids: number[];
  amount: number;
}
export interface Picked {
  ids: number[];
  total: number;
  /** أقل مبلغ يمكن طلبه، إذا لم يناسب المطلوب أي شحنة */
  smallest: number;
}

/**
 * يختار ما يدخل الدفعة. الخصومات كلها أولاً، ثم الشحنات من الأقدم.
 * الشحنة الأكبر مما بقي تُتخطى إلى التالية، لأن حق الشحنة لا يُقسم.
 */
export function pick(ready: readonly ReadyLine[], wanted: number | null): Picked {
  const debts = ready.filter(({ amount }) => amount < 0);
  const owed = debts.reduce((sum, { amount }) => sum - amount, 0);
  const picked = { ids: debts.flatMap(({ ids }) => ids), total: -owed };
  let smallest = Number.POSITIVE_INFINITY;
  for (const { ids, amount } of ready) {
    if (amount < 0) continue;
    if (amount > owed) smallest = Math.min(smallest, amount - owed);
    if (wanted !== null && picked.total + amount > wanted) continue;
    picked.ids.push(...ids);
    picked.total += amount;
  }
  return { ...picked, smallest: Number.isFinite(smallest) ? smallest : 0 };
}

export async function readyOf(tx: Tx, merchantId: number): Promise<ReadyLine[]> {
  const isTheirs = await payableTo(tx, merchantId);
  const lines = await elevated(tx, () =>
    tx
      .select({
        id: merchantDues.id,
        amount: merchantDues.amount,
        shipmentId: merchantDues.shipmentId,
        advanceId: merchantDues.advanceId,
      })
      .from(merchantDues)
      .leftJoin(earlyDues, WITH_EARLY)
      .where(and(isTheirs, IS_PAYABLE))
      .orderBy(asc(merchantDues.at), asc(merchantDues.id)),
  );
  const shared = new Map<number, ReadyLine>();
  const ready: ReadyLine[] = [];
  for (const { id, amount, shipmentId, advanceId } of lines) {
    const isShared = advanceId !== null && shipmentId !== null;
    const known = isShared ? shared.get(shipmentId) : undefined;
    if (known) {
      known.ids.push(id);
      known.amount += amount;
      continue;
    }
    const line = { ids: [id], amount };
    ready.push(line);
    if (isShared) shared.set(shipmentId, line);
  }
  return ready;
}

export const reserve = (tx: Tx, payoutId: number, ids: number[]) =>
  elevated(tx, () =>
    tx.update(merchantDues).set({ payoutId }).where(inArray(merchantDues.id, ids)),
  );
export const release = (tx: Tx, payoutId: number) =>
  elevated(tx, () =>
    tx.update(merchantDues).set({ payoutId: null }).where(eq(merchantDues.payoutId, payoutId)),
  );

/** كما في فهرس payouts_one_open */
export const PAYOUT_IS_OPEN = sql`${payouts.status} in
  ('requested', 'reviewed', 'approved', 'out')`;
const STILL_IN_BOX = sql`${payouts.status} in ('requested', 'reviewed', 'approved')`;

/** دُفع، أو خرج نقده مع من يحمله */
export async function hasLeftBox(
  tx: Tx,
  { payoutId }: { payoutId: number | null },
): Promise<boolean> {
  if (payoutId === null) return false;
  const [row] = await elevated(tx, () =>
    tx.select({ status: payouts.status }).from(payouts).where(eq(payouts.id, payoutId)),
  );
  return row?.status === "out" || row?.status === "paid";
}

/** الدفعة المفتوحة التي فيها مال التاجر، له أو لشريكه، ما دام مالها في الصندوق */
export const openInBox = (tx: Tx, merchantId: number) =>
  elevated(tx, async () => {
    const [open] = await tx
      .select()
      .from(payouts)
      .where(
        and(
          eq(payouts.merchantId, sql`coalesce(${payeeOf(merchantId)}, ${merchantId})`),
          STILL_IN_BOX,
        ),
      );
    return open;
  });

/**
 * بعد أن خرج سطر من دفعة أو ظهر خصم على التاجر: يُحسب المبلغ من جديد بلا موافقة جديدة.
 * لا يزيد أبداً، لأن الذي يدخل هنا خصم. وإذا لم يبقَ شيء أُلغيت الدفعة.
 */
export async function recountOpenPayout(tx: Tx, merchantId: number): Promise<void> {
  const open = await openInBox(tx, merchantId);
  if (!open) return;
  const isTheirs = await payableTo(tx, open.merchantId);
  await elevated(tx, async () => {
    await tx
      .update(merchantDues)
      .set({ payoutId: open.id })
      .where(
        and(
          isTheirs,
          IS_READY,
          lt(merchantDues.amount, 0),
          ne(merchantDues.kind, "advance_repaid"),
        ),
      );
    const { total, count } = await sumOf(tx, eq(merchantDues.payoutId, open.id));
    if (total > 0) {
      await tx
        .update(payouts)
        .set({ amount: total, lineCount: count })
        .where(eq(payouts.id, open.id));
      return;
    }
    await release(tx, open.id);
    await tx
      .update(payouts)
      .set({
        status: "cancelled",
        amount: 0,
        lineCount: 0,
        ownerBy: null,
        endedAt: new Date(),
        note: "لم يبقَ فيها مبلغ بعد خصم ما على التاجر",
      })
      .where(eq(payouts.id, open.id));
  });
}

export async function sumOf(tx: Tx, where: SQL): Promise<{ total: number; count: number }> {
  return onlyRow(
    await tx
      .select({
        total: sql<number>`coalesce(sum(${merchantDues.amount}), 0)`.mapWith(Number),
        count: sql<number>`count(*)::int`,
      })
      .from(merchantDues)
      .where(where),
  );
}
