/** ما تكتبه كل شحنة في الدفتر: تسليمها، وإلغاء تسليمها، وأجرة راجعها */
import {
  can,
  cancelledDeliveryLines,
  carrierDeliveryLines,
  type Delivery,
  type DueKind,
  deliveryLines,
  reversed,
} from "@dahab/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { agreements, merchantDues, users } from "../../db/schema/index.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { postEntry } from "../../lib/ledger.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import { openClosing } from "../cash/closing-steps.ts";
import { holdCourier } from "../courier-days/duty.ts";
import { whoOwes } from "../courier-days/main-courier.ts";
import { pauseAfterCancels } from "../early-pay/pause.ts";
import { hasLeftBox, lockMerchantMoney, payeeOf, recountOpenPayout } from "../payouts/dues.ts";
import { isOpen, owedAtReturn, siblingsOf } from "../shipments/order-parcels.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { carrierFeeOf } from "./carrier-fee.ts";
import { recordFeePaid, undoFeePaid } from "./fee-paid.ts";
import { followOldDue, wasReturnCharged } from "./old-dues.ts";
import { addShare, ownersOf, shareLines, shareOf, takeBackShare } from "./partner-share.ts";
import { commissionOf } from "./pay-levels.ts";
import { isVisitPaid, keepVisitPay, unpaidCommission } from "./visit-commission.ts";

export async function followMoney(tx: Tx, happening: ShipmentHappening): Promise<void> {
  await undoFeePaid(tx, happening);
  switch (happening.type) {
    case "fail_attempt":
      return recordFeePaid(tx, happening);
    case "deliver":
    case "force_deliver":
      await recordDelivery(tx, happening);
      return followOldDue(tx, happening, "ended");
    case "correct_delivery":
    case "cancel_delivery":
      await undoDelivery(tx, happening);
      return followOldDue(tx, happening, "open");
    case "return_to_merchant":
      await chargeReturn(tx, happening);
      return followOldDue(tx, happening, "ended");
    case "declare_lost":
      return followOldDue(tx, happening, "ended");
    case "recover":
      return followOldDue(tx, happening, "open");
    default:
      return;
  }
}

/** المبلغ على الشركة حتى تسويتها. أجرتها من سعرها لهذه المحافظة يوم استلمتها */
async function recordByCarrier(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { after } = happening;
  const { carrierId, fee } = after;
  if (carrierId === null || fee === null) {
    throw new Error(`${after.number} was delivered by no carrier or has no fee`);
  }
  const cash = after.codAmount;
  const carrierFee = await carrierFeeOf(tx, after.id);
  const share = await shareOf(tx, after);
  const delivered = carrierDeliveryLines({
    ...{ merchantId: after.merchantId, branchId: after.currentBranchId },
    ...{ carrierId, cash, fee, carrierFee },
  });
  await postEntry(tx, {
    ...about(happening),
    kind: "delivery",
    lines: [...delivered, ...shareLines(share, after)],
  });
  const cashAt = cash === 0 ? happening.at : null;
  await addDue(tx, after, "delivery", {
    ...{ at: happening.at, amount: cash - fee, cash, fee, carrierId, commission: carrierFee },
    cashAt,
  });
  await addShare(tx, happening, share, cashAt);
}

/** المبلغ يصير بذمة من كانت بعهدته لحظة التسليم، أو مندوبه الرئيسي */
async function recordDelivery(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { before, after } = happening;
  if (before?.holderType === "carrier") return recordByCarrier(tx, happening);
  const holderId = before?.holderUserId;
  if (!holderId || after.fee === null) {
    throw new Error(`${after.number} was delivered with no courier or no fee`);
  }
  const courierId = await whoOwes(tx, holderId);
  const branchId = after.currentBranchId;
  const delivery: Delivery = {
    merchantId: after.merchantId,
    branchId,
    courierId,
    cash: after.codAmount,
    fee: after.fee,
    commission: (await isVisitPaid(tx, after, { courierId, at: happening.at }))
      ? 0
      : await commissionOf(tx, courierId, after),
  };
  const share = await shareOf(tx, after);
  const lines = [...deliveryLines(delivery), ...shareLines(share, after)];
  if (lines.length) await postEntry(tx, { ...about(happening), kind: "delivery", lines });
  // بلا نقد لا شيء ينتظر وصوله
  const cashAt = delivery.cash === 0 ? happening.at : null;
  await addDue(tx, after, "delivery", {
    at: happening.at,
    amount: delivery.cash - delivery.fee,
    cash: delivery.cash,
    fee: delivery.fee,
    commission: delivery.commission,
    ...takenFrom(courierId, holderId),
    ...happening.proof,
    cashAt,
  });
  await addShare(tx, happening, share, cashAt);
}

/** من عليه النقد، ومن قبضه إذا كان غيره */
export const takenFrom = (courierId: string, holderId: string) => ({
  courierId,
  collectedBy: holderId === courierId ? null : holderId,
});

/**
 * قبل إقفال نقد المندوب يُمحى أثر التسليم كله.
 * وبعده يُسجل عكسه، ويصير النقد أمانة حتى يُعرف من دفعه (ت12).
 */
async function undoDelivery(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { after } = happening;
  const due = await holdDelivery(tx, after);
  if (due?.carrierId) return undoByCarrier(tx, happening, { ...due, carrierId: due.carrierId });
  if (!due?.courierId) throw new Error(`${after.number} has no delivery to undo`);
  // المعدود الآن حُسبت عمولته، فلا تتغير قبل أن يُثبَّت
  const isBeingCounted = (await openClosing(tx, due.courierId)) !== undefined;
  if (isBeingCounted || (happening.type === "cancel_delivery" && due.cashAt === null)) {
    throw new AppError(409, "cash_waiting", "ينتظر استلام نقد المندوب، ثم يُلغى التسليم");
  }
  await takeBackDue(tx, happening, due);
  const shareBack = await takeBackShare(tx, happening);
  if (happening.type === "cancel_delivery") await pauseAfterCancels(tx, after.merchantId);
  // ما بقيت زيارته قائمة لا تُعكس عمولتها ولا تُطلب ممن أخذها عند العدّ
  const kept = await keepVisitPay(tx, happening, { ...due, courierId: due.courierId });
  const earned = kept ? 0 : due.commission;
  const commission =
    earned && (due.cashAt !== null || after.orderNumber !== null)
      ? await unpaidCommission(tx, after, { ...due, courierId: due.courierId })
      : earned;
  const delivery: Delivery = {
    merchantId: due.merchantId,
    branchId: due.branchId,
    courierId: due.courierId,
    cash: due.cash,
    fee: due.fee,
    commission,
  };
  if (due.cashAt === null || due.cash === 0) {
    const lines = [...reversed(deliveryLines(delivery)), ...shareBack];
    if (lines.length) await postEntry(tx, { ...about(happening), kind: "delivery_undone", lines });
    return;
  }
  await postEntry(tx, {
    ...about(happening),
    kind: "delivery_cancelled",
    lines: [...cancelledDeliveryLines(delivery), ...shareBack],
  });
  // الأمانة لا تبقى بلا قضية تنتهي بإعادتها لصاحبها
  await openCashCase(tx, {
    subject: { shipmentId: after.id },
    branchId: due.branchId,
    difference: due.cash,
    holder: await holderOf(tx, due.courierId),
    actor: happening.actor,
    note: [happening.note, takenCommission(earned - commission)].filter(Boolean).join(". "),
  });
}

/** يقفل ما قُبض عنها وحق تاجرها، ثم يقرؤه. الزيادة التي لم تُحسم قضيتها تمنع كل تغيير فيه */
export async function holdDelivery(tx: Tx, row: ShipmentRow) {
  // مال التاجر وشريكه ثم من عليه نقدها، فلا يبدأ عدّه ونحن نغيّر ما عليه
  for (const owner of await ownersOf(tx, row)) await lockMerchantMoney(tx, owner);
  const owes = (await deliveryDueOf(tx, row.id))?.courierId;
  if (owes) await holdCourier(tx, owes);
  await assertNoDeposit(tx, row.id);
  return deliveryDueOf(tx, row.id);
}

export async function assertNoDeposit(tx: Tx, shipmentId: number): Promise<void> {
  if ((await openCasesOf(tx, shipmentId, ["cash_surplus"])).length === 0) return;
  const text = "منها أمانة للزبون لم تُحسم. تُحسم قضيتها أولاً";
  throw new AppError(409, "deposit_open", text);
}

export const deliveryDueOf = (tx: Tx, shipmentId: number) =>
  elevated(tx, async () => {
    const [due] = await tx
      .select()
      .from(merchantDues)
      .where(
        and(
          eq(merchantDues.shipmentId, shipmentId),
          eq(merchantDues.kind, "delivery"),
          isNull(merchantDues.voidAt),
        ),
      )
      .orderBy(desc(merchantDues.id))
      .limit(1);
    return due;
  });

/** عكس قيدها تماماً، سُوّيت أم لم تُسوَّ: ما دفعته عنها يصير لها في التسوية القادمة */
async function undoByCarrier(
  tx: Tx,
  happening: ShipmentHappening,
  due: typeof merchantDues.$inferSelect & { carrierId: number },
): Promise<void> {
  await takeBackDue(tx, happening, due);
  const shareBack = await takeBackShare(tx, happening);
  await postEntry(tx, {
    ...about(happening),
    kind: "delivery_undone",
    lines: [
      ...reversed(carrierDeliveryLines({ ...due, carrierFee: due.commission })),
      ...shareBack,
    ],
  });
}

/** لا تُسترد وحدها، فتُكتب في القضية حتى يقررها من يحسمها (ت13 ب) */
const takenCommission = (taken: number): string | null =>
  taken > 0 ? `أخذ المندوب عمولة هذا التسليم: ${taken.toLocaleString("en")} د.ع` : null;

/** المندوب الذي عليه نقدها */
export const holderOf = async (tx: Tx, id: string) =>
  onlyRow(
    await elevated(tx, () =>
      tx.select({ id: users.id, name: users.fullName }).from(users).where(eq(users.id, id)),
    ),
  );

/** حق لم يخرج من الصندوق يُلغى وتنقص دفعته. وما استلمه التاجر يصير خصماً عليه */
async function takeBackDue(
  tx: Tx,
  { type, actor, after, at }: ShipmentHappening,
  due: typeof merchantDues.$inferSelect,
): Promise<void> {
  if (await hasLeftBox(tx, due)) {
    // دُفع قبل أن يصل نقده، فتصحيحه يجعل التاجر مديناً
    if (due.cashAt === null && !(actor && can(actor, "payouts.approve"))) {
      throw forbidden("دُفع حق التاجر عنها، فيصحح تسليمها مدير الفرع");
    }
    const kind = type === "correct_delivery" ? "delivery_undone" : "delivery_cancelled";
    await addDue(tx, after, kind, { at, amount: -due.amount, cashAt: at });
    // نقدها لن يأتي من المندوب، فلا تبقى محسوبة عليه ولا على سقف التاجر
    if (due.cashAt === null && due.paidAt === null) {
      // خرج مع حامله وقد يعود به: يبقى السطر أمام خصمه، فلا يصير التاجر مديناً بما لم يستلمه
      await elevated(tx, () =>
        tx.update(merchantDues).set({ cashAt: at }).where(eq(merchantDues.id, due.id)),
      );
    } else if (due.cashAt === null) await voidDue(tx, due.id, { voidAt: at });
  } else {
    await voidDue(tx, due.id, { voidAt: at, payoutId: null });
  }
  await recountOpenPayout(tx, due.merchantId);
}

export const voidDue = (tx: Tx, id: number, values: { voidAt: Date; payoutId?: null }) =>
  elevated(tx, () => tx.update(merchantDues).set(values).where(eq(merchantDues.id, id)));

/** أجرة الراجع من اتفاق التاجر، ثم من أرقام الفرع. الأصل أنها صفر */
async function chargeReturn(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { after, at } = happening;
  // قسم من شحنة سُلّمت، وأجرتها دُفعت
  if (after.splitFromId !== null || (await wasReturnCharged(tx, after))) return;
  // ما دفعه الزبون من أجرتنا لا يُطلب من التاجر مرة ثانية
  const fee = await owedAtReturn(tx, after, () => returnFeeOf(tx, after));
  if (fee <= 0) return;
  await lockMerchantMoney(tx, after.merchantId);
  await postEntry(tx, {
    ...about(happening),
    kind: "return_fee",
    lines: [
      { account: "merchant_due", merchantId: after.merchantId, change: -fee },
      { account: "fee_revenue", branchId: after.currentBranchId, change: fee },
    ],
  });
  await addDue(tx, after, "return_fee", { at, amount: -fee, fee, cashAt: at });
  await recountOpenPayout(tx, after.merchantId);
}

/**
 * أجرة الرجوع كما يراها صاحب الشحنة. رجعت: ما حُسب عليه فعلاً. وفي طريقها إليه: ما يُحسب عند رجوعها
 * بالقاعدة نفسها. null: طرد آخر من طلبها ما زال في الطريق، أو حُسبت في النظام القديم فلا نعرف كم
 */
export const returnOwed = (tx: Tx, row: ShipmentRow): Promise<number | null> =>
  elevated(tx, async () => {
    if (row.splitFromId !== null) return 0;
    if (await wasReturnCharged(tx, row)) return null;
    if (row.status === "returned") {
      const { charged } = onlyRow(
        await tx
          .select({ charged: sql<number>`coalesce(sum(${merchantDues.fee}), 0)`.mapWith(Number) })
          .from(merchantDues)
          .where(
            and(
              eq(merchantDues.shipmentId, row.id),
              eq(merchantDues.kind, "return_fee"),
              isNull(merchantDues.voidAt),
            ),
          ),
      );
      if (charged > 0) return charged;
    }
    if ((await siblingsOf(tx, row)).some(isOpen)) return null;
    if (row.status === "returned") return 0;
    return Math.max(0, await owedAtReturn(tx, row, () => returnFeeOf(tx, row)));
  });

async function returnFeeOf(tx: Tx, row: ShipmentRow): Promise<number> {
  if (row.agreementId !== null) {
    const id = row.agreementId;
    // من يسلّم الراجع لا يرى الأسعار، والقيد يحتاجها
    const [agreed] = await elevated(tx, () =>
      tx.select({ returnFee: agreements.returnFee }).from(agreements).where(eq(agreements.id, id)),
    );
    if (agreed && agreed.returnFee !== null) return agreed.returnFee;
  }
  return (await workplaceOf(tx, row.originBranchId)).rules.returnFee;
}

export const about = ({ at, actor, after, note }: ShipmentHappening) => ({
  at,
  actor,
  branchId: after.currentBranchId,
  shipmentId: after.id,
  note: note ?? null,
});

export const addDue = (
  tx: Tx,
  { id, merchantId, currentBranchId }: ShipmentRow,
  kind: DueKind,
  values: Omit<typeof merchantDues.$inferInsert, "kind" | "merchantId" | "shipmentId" | "branchId">,
) =>
  elevated(tx, () =>
    tx.insert(merchantDues).values({
      ...{ ...values, kind, merchantId, shipmentId: id, branchId: currentBranchId },
      payeeId: payeeOf(merchantId),
    }),
  );
