/** ثمن قطعة رجعت بعد التسليم: يعود إلى الزبون، وينقص من حق التاجر */
import { formatMoney, pieceRefundLines, type Refunder } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { openClosing } from "../cash/closing-steps.ts";
import { hasLeftBox, recountOpenPayout } from "../payouts/dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { assertNoDeposit, deliveryDueOf, holdDelivery, holderOf } from "./shipment-money.ts";

type Due = NonNullable<Awaited<ReturnType<typeof deliveryDueOf>>>;
/** من سلّمها مندوب عندنا، ولم يخرج حق تاجرها من الصندوق */
type Refundable = Due & { courierId: string };

const isCounted = ({ cashAt }: Due): boolean => cashAt !== null;

/** لماذا لا يُعاد شيء من مبلغها الآن */
async function assertRefundable(tx: Tx, due: Due | undefined): Promise<Refundable> {
  if (!due?.courierId) {
    throw new AppError(409, "no_delivery", "لم يسلّمها مندوب من هذا النظام");
  }
  if (await hasLeftBox(tx, due)) {
    const text = "استلم التاجر حقها، فلا يُخصم منه وحده. افتح تذكرة وتتفقون معه";
    throw new AppError(409, "already_paid", text);
  }
  if (!isCounted(due) && (await openClosing(tx, due.courierId))) {
    throw new AppError(409, "cash_waiting", "يُعدّ نقد المندوب الآن. أعد المحاولة بعد تثبيت العدّ");
  }
  return { ...due, courierId: due.courierId };
}

/** قبل أن يكتب الموظف شيئاً: من يعيد المبلغ، أو لماذا لا يُعاد. بلا مبلغ، فقد لا يكون عُدّ بعد */
export async function refunderOf(
  tx: Tx,
  row: ShipmentRow,
): Promise<{ by: Refunder; stopped: string | null }> {
  const due = await deliveryDueOf(tx, row.id);
  const by = due && !isCounted(due) ? "courier" : "branch";
  try {
    await assertNoDeposit(tx, row.id);
    await assertRefundable(tx, due);
    return { by, stopped: null };
  } catch (error) {
    if (error instanceof AppError) return { by, stopped: error.message };
    throw error;
  }
}

interface Refund {
  amount: number;
  by: Refunder;
  actor: Actor;
  note: string;
}

/** ما يُعاد منه، ومن يعيده يستطيع. كل سبب للرفض غير المبلغ يُفحص هنا، ومن يناديها أقفل الشحنة */
export async function holdRefundable(tx: Tx, row: ShipmentRow, by: Refunder): Promise<Refundable> {
  const due = await assertRefundable(tx, await holdDelivery(tx, row));
  if (by === "courier" && isCounted(due)) {
    const text = "ثُبّت عدّ نقد المندوب، فالمبلغ في صندوق الفرع والفرع يعيده";
    throw new AppError(409, "closing_approved", text);
  }
  if (by === "branch" && !isCounted(due)) {
    throw new AppError(409, "cash_with_courier", "نقدها ما زال عند المندوب، فيعيده هو");
  }
  return due;
}

/**
 * نقد لم يُعدّ ينقص من ذمة المندوب، لأنه أعاد المبلغ من يده.
 * وما وصل الصندوق يصير أمانة بقضيتها، فيخرج للزبون بالطريق نفسه الذي تخرج به كل أمانة.
 */
export async function refundPiece(
  tx: Tx,
  row: ShipmentRow,
  due: Refundable,
  { amount, by, actor, note }: Refund,
): Promise<void> {
  const at = new Date();
  const { branchId, courierId } = due;
  await postEntry(tx, {
    kind: "piece_taken_back",
    ...{ at, branchId, actor, shipmentId: row.id, note },
    lines: pieceRefundLines(due, amount, by),
  });
  const cash = due.cash - amount;
  await elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({
        ...{ cash, amount: due.amount - amount },
        // بلا نقد لا شيء ينتظر وصوله
        ...(cash === 0 && due.cashAt === null && { cashAt: at }),
      })
      .where(eq(merchantDues.id, due.id)),
  );
  if (by === "branch") {
    await openCashCase(tx, {
      subject: { shipmentId: row.id },
      ...{ branchId, difference: amount, actor },
      holder: await holderOf(tx, courierId),
      note: `ثمن قطعة أرجعها الزبون: ${formatMoney(amount)}. ${note}`,
    });
  }
  await recountOpenPayout(tx, due.merchantId);
}
