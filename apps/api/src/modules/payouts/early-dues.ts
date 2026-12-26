/** ما يدخل الدفعة قبل وصول نقده: يُفحص السقف من جديد عند الموافقة، ويخرج كله إذا توقف «عند التسليم» */
import type { OwnMoney } from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { earlyPays, merchantDues, payouts } from "../../db/schema/index.ts";
import { openInBox, recountOpenPayout, sumOf } from "./dues.ts";
import type { PayoutRow } from "./payout-rules.ts";

const earlyIn = (payoutId: number) =>
  and(eq(merchantDues.payoutId, payoutId), isNull(merchantDues.cashAt));

const NOT_ENDED = sql`(${earlyPays.endsAt} is null or ${earlyPays.endsAt} > now())`;
export const IS_RUNNING = and(
  eq(earlyPays.status, "active"),
  isNull(earlyPays.pausedAt),
  NOT_ENDED,
);

/** سقف التاجر وما استعمل منه الآن، وهل أوقفناه. null لمن يُدفع له بعد وصول المال */
export async function earlyOf(tx: Tx, merchantId: number): Promise<OwnMoney["early"]> {
  const [active] = await tx
    .select({
      ceiling: earlyPays.ceiling,
      used: sql<number>`early_pay_used(${earlyPays.merchantId})`.mapWith(Number),
      isPaused: sql<boolean>`${earlyPays.pausedAt} is not null`,
    })
    .from(earlyPays)
    .where(and(eq(earlyPays.merchantId, merchantId), eq(earlyPays.status, "active"), NOT_ENDED));
  return active ?? null;
}

/**
 * يُخرج من الدفعة أحدث ما زاد على السقف، أو كل ما لم يصل نقده إذا لم يعد التاجر «عند التسليم».
 * قد تُلغى الدفعة إذا لم يبقَ فيها شيء.
 */
export async function fitToCeiling(tx: Tx, { id, merchantId }: PayoutRow): Promise<void> {
  const extra = await elevated(tx, async () => {
    const early = await tx
      .select({ id: merchantDues.id, amount: merchantDues.amount })
      .from(merchantDues)
      .where(earlyIn(id))
      .orderBy(asc(merchantDues.at), asc(merchantDues.id));
    if (early.length === 0) return [];
    const [running] = await tx
      .select({
        room: sql<number>`${earlyPays.ceiling} - early_pay_used(${earlyPays.merchantId})`.mapWith(
          Number,
        ),
      })
      .from(earlyPays)
      .where(and(eq(earlyPays.merchantId, merchantId), IS_RUNNING));
    if (!running) return early;
    // هذه الأسطر محسوبة من السقف، فالزائد هو ما نقص به الباقي عن الصفر
    let over = -running.room;
    const dropped = [];
    for (const line of early.toReversed()) {
      if (over <= 0) break;
      dropped.push(line);
      over -= line.amount;
    }
    return dropped;
  });
  if (extra.length === 0) return;
  await takeOut(
    tx,
    extra.map((line) => line.id),
  );
  await recountOpenPayout(tx, merchantId);
}

/**
 * توقف «عند التسليم»: يخرج من دفعة التاجر كل ما لم يصل نقده ولم يخرج من الصندوق.
 * والمعتمدة يُدفع باقيها بدفعة رقمها جديد، وتبقى القديمة ملغاة.
 */
export async function dropEarly(tx: Tx, merchantId: number): Promise<void> {
  const open = await openInBox(tx, merchantId);
  if (!open) return;
  const early = await elevated(tx, () =>
    tx.select({ id: merchantDues.id }).from(merchantDues).where(earlyIn(open.id)),
  );
  if (early.length === 0) return;
  await takeOut(
    tx,
    early.map((line) => line.id),
  );
  if (open.status === "approved") await replace(tx, open);
  await recountOpenPayout(tx, merchantId);
}

/** عاد مالها إلى الصندوق بعد أن توقف «عند التسليم»، فتُعامل كأنها لم تخرج */
export async function dropEarlyIfPaused(tx: Tx, merchantId: number): Promise<void> {
  const [paused] = await elevated(tx, () =>
    tx
      .select({ id: earlyPays.id })
      .from(earlyPays)
      .where(
        and(
          eq(earlyPays.merchantId, merchantId),
          eq(earlyPays.status, "active"),
          isNotNull(earlyPays.pausedAt),
        ),
      ),
  );
  if (paused) await dropEarly(tx, merchantId);
}

const takeOut = (tx: Tx, ids: number[]) =>
  elevated(tx, () =>
    tx.update(merchantDues).set({ payoutId: null }).where(inArray(merchantDues.id, ids)),
  );

/** إذا لم يبقَ في القديمة مبلغ فلا بديل لها، والحساب بعدها يلغيها */
async function replace(tx: Tx, old: PayoutRow): Promise<void> {
  await elevated(tx, async () => {
    const left = await sumOf(tx, eq(merchantDues.payoutId, old.id));
    if (left.total <= 0) return;
    await tx
      .update(payouts)
      .set({
        status: "cancelled",
        ownerBy: null,
        endedAt: new Date(),
        note: "توقف الدفع عند التسليم، وصدرت دفعة بدلها بما وصل نقده",
      })
      .where(eq(payouts.id, old.id));
    const { id: _, requestId: __, ...copied } = old;
    const fresh = onlyRow(
      await tx
        .insert(payouts)
        .values({ ...copied, amount: left.total, lineCount: left.count, replacesId: old.id })
        .returning({ id: payouts.id }),
    );
    await tx
      .update(merchantDues)
      .set({ payoutId: fresh.id })
      .where(eq(merchantDues.payoutId, old.id));
  });
}
