/** رفضها الزبون ودفع أجرة التوصيل: نقد على المندوب حتى يُعدّ، وأجرة لنا، ولا شيء على التاجر */
import { returnPaidLines, reversed } from "@dahab/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { postEntry } from "../../lib/ledger.ts";
import { openClosing } from "../cash/closing-steps.ts";
import { holdCourier } from "../courier-days/duty.ts";
import { takenBy, whoOwes } from "../courier-days/main-courier.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { about, addDue, takenFrom, voidDue } from "./shipment-money.ts";

const isPaidFor = (shipmentId: number) =>
  and(
    eq(merchantDues.shipmentId, shipmentId),
    eq(merchantDues.kind, "return_paid"),
    isNull(merchantDues.voidAt),
  );

export async function recordFeePaid(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { before, after, at, feePaid } = happening;
  if (!feePaid) return;
  const holderId = before?.holderUserId;
  if (!holderId) throw new Error(`${after.number} was refused with no courier`);
  const courierId = await whoOwes(tx, holderId);
  const lines = returnPaidLines({ courierId, branchId: after.currentBranchId }, feePaid);
  await postEntry(tx, { ...about(happening), kind: "return_paid", lines });
  const taken = takenFrom(courierId, holderId);
  await addDue(tx, after, "return_paid", { at, amount: 0, cash: feePaid, fee: feePaid, ...taken });
}

/** قبضها هذا المندوب ولم يسلّم نقدها، فما زال يصححها */
async function uncountedFee(tx: Tx, row: ShipmentRow) {
  const { holderUserId } = row;
  if (row.returnDecidedAt === null || holderUserId === null) return;
  return elevated(tx, async () => {
    const [due] = await tx
      .select()
      .from(merchantDues)
      .where(and(isPaidFor(row.id), takenBy(holderUserId), isNull(merchantDues.cashAt)));
    return due;
  });
}

export const hasUncountedFee = async (tx: Tx, row: ShipmentRow): Promise<boolean> =>
  (await uncountedFee(tx, row)) !== undefined;

/** نتيجة جديدة للزيارة نفسها: سلّمها بعدها، أو أخطأ في الأجرة، فتُعكس الأولى كاملة */
const CORRECTS: readonly ShipmentHappening["type"][] = [
  "deliver",
  "force_deliver",
  "fail_attempt",
  "postpone",
];
export async function undoFeePaid(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, before, after, at } = happening;
  if (!before || !CORRECTS.includes(type)) return;
  const owes = (await uncountedFee(tx, before))?.courierId;
  if (!owes) return;
  await lockMerchantMoney(tx, after.merchantId);
  await holdCourier(tx, owes);
  // قد يكون عُدّ ونحن ننتظر القفل
  const due = await uncountedFee(tx, before);
  if (!due?.courierId || (await openClosing(tx, due.courierId))) {
    throw new AppError(409, "cash_waiting", "يُعدّ نقد المندوب الآن، وأجرتها معه فلا تُصحح");
  }
  await voidDue(tx, due.id, { voidAt: at, payoutId: null });
  await postEntry(tx, {
    ...about(happening),
    kind: "return_paid_undone",
    lines: reversed(
      returnPaidLines({ courierId: due.courierId, branchId: due.branchId }, due.cash),
    ),
  });
}

export const feePaidBy = async (tx: Tx, shipmentId: number): Promise<number> =>
  (await paidWith(tx, shipmentId)).amount;

const paidWith = (tx: Tx, shipmentId: number) =>
  elevated(tx, async () =>
    onlyRow(
      await tx
        .select({
          amount: sql<number>`coalesce(sum(${merchantDues.fee}), 0)`.mapWith(Number),
          isCounted: sql<boolean>`coalesce(bool_and(${merchantDues.cashAt} is not null), true)`,
        })
        .from(merchantDues)
        .where(isPaidFor(shipmentId)),
    ),
  );

/** لصفحة الشحنة. من يعدّ نقد المندوب لا يعرف قبل العدّ أنها دُفعت، فأجرتها معروفة ومنها يعرف ما معه */
export async function feePaidSeen(
  tx: Tx,
  actor: Actor,
  shipmentId: number,
): Promise<{ feePaid: number | null; isHidden: boolean }> {
  const { amount, isCounted } = await paidWith(tx, shipmentId);
  const isHidden = amount > 0 && !isCounted && countsCash(actor);
  return { feePaid: isHidden || amount === 0 ? null : amount, isHidden };
}
