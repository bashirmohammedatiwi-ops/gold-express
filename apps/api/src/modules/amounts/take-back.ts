/** أرجع الزبون قطعة بعد أن سُلّمت: تصير الشحنة جزئية، والقطعة راجعاً في المخزن، وثمنها يعود إليه */
import type { ComesBack, TakeBackBody, TakeBackOffer } from "@dahab/shared";
import { and, desc, eq } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { amountRequests, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { attemptsOf, reserveAttempt } from "../auth/throttle.ts";
import { holdRefundable, refunderOf, refundPiece } from "../money/piece-refund.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import type { AmountRow } from "./amount-file.ts";
import { assertMakesSense, partialStopped } from "./amount-requests.service.ts";
import { backColumns } from "./comes-back.ts";

export const takeBackOffer = (db: Db, actor: Actor, number: string): Promise<TakeBackOffer> =>
  db.asActor(actor, async (tx) => {
    const [row] = await tx
      .select()
      .from(shipments)
      .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
    if (!row) throw notFound("الشحنة");
    const isPrepaid = row.codAmount === 0;
    const { by, stopped } = await refunderOf(tx, row);
    return {
      ...{ by, isPrepaid, courierName: row.courierName },
      // مدفوعة مسبقاً لا يعود من مبلغها شيء، فلا يمنعها ما حدث لحق تاجرها
      stopped: (await partialStopped(tx, row)) ?? (isPrepaid ? null : stopped),
    };
  });

/** رُفض كل ما قد يُرفض غيره، وبقي أن المكتوب أكثر من مبلغها */
class MoreThanPaid extends Error {}

/** أول محاولات خطأ في الكتابة. وما بعدها يضيّق على مبلغ لا يحق له أن يعرفه */
const MOST_TOO_HIGH = 3;
const tooHighKey = ({ id }: ShipmentRow) => `refund-too-high:${id}`;
const DAY_MINUTES = 24 * 60;

/**
 * رقم الراجع. الطلب نفسه مرة ثانية يعيد رقمه ولا يفعل شيئاً.
 * رفض «أكثر من مبلغها» جواب عن المبلغ: من أُخفي عنه يبقى سؤاله مكتوباً باسمه، ومعدوداً.
 */
export async function takeBack(
  db: Db,
  operations: OperationsService,
  actor: Actor,
  number: string,
  body: TakeBackBody,
  meta: RequestMeta,
): Promise<{ part: string }> {
  const part = await db.asActor(actor, async (tx) => {
    const row = await lockShipment(tx, actor, number);
    const isHidden = await hidesAmount(tx, actor, row);
    try {
      // إذا رُفض عاد كل ما كُتب، وبقي أن يُسجل السؤال نفسه
      return await tx.transaction((inner) =>
        take(inner, { operations, actor, row, isHidden }, body),
      );
    } catch (error) {
      if (!(error instanceof MoreThanPaid)) throw error;
      if (isHidden) await writeDownAsked(tx, actor, row, body.refund, meta);
      return null;
    }
  });
  if (part === null) throw invalidField("refund", "أكثر من مبلغها");
  return { part };
}

interface Taking {
  operations: OperationsService;
  actor: Actor;
  row: ShipmentRow;
  isHidden: boolean;
}
async function take(
  tx: Tx,
  { operations, actor, row, isHidden }: Taking,
  { requestId, refund, by, note, ...what }: TakeBackBody,
): Promise<string> {
  const asked = { id: requestId, operation: "take_back", number: row.number } as const;
  const isRepeated = (await claimRequest(tx, { actorId: actor.id }, asked)) !== null;
  if (isRepeated) return partOf(tx, row);
  await operations.assertAllowed(tx, actor, row, "take_back");
  if (refund === 0 && row.codAmount > 0) throw invalidField("refund", "اكتب ما يعود إلى الزبون");
  const back: ComesBack = { kind: "partial", ...what };
  await assertMakesSense(tx, row, row.codAmount - refund, back);
  const due = row.codAmount > 0 ? await holdRefundable(tx, row, by) : null;
  if (isHidden) await assertAskedFew(tx, row);
  if (refund > row.codAmount) throw new MoreThanPaid();
  if (due) await refundPiece(tx, row, due, { amount: refund, by, actor, note });
  const agreed = await saveAgreement(tx, actor, row, { requestId, refund, note, back });
  await operations.takePieceBack(tx, actor, row, agreed, note);
  await completeRequest(tx, requestId, row.id);
  return partOf(tx, row);
}

const hidesAmount = async (tx: Tx, actor: Actor, { id }: ShipmentRow): Promise<boolean> =>
  onlyRow(
    await tx
      .select({ amount: visibleAmount(actor) })
      .from(shipments)
      .where(eq(shipments.id, id)),
  ).amount === null;

async function assertAskedFew(tx: Tx, row: ShipmentRow): Promise<void> {
  if ((await attemptsOf(tx, tooHighKey(row), DAY_MINUTES)) < MOST_TOO_HIGH) return;
  const text = "كُتب لها أكثر من مبلغها مرات اليوم. تُكمل بعد أن يُعدّ نقد المندوب";
  throw new AppError(429, "asked_too_much", text);
}

/** يخص من يشهد على العدّ، فيقرؤه من فوقه */
async function writeDownAsked(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  refund: number,
  meta: RequestMeta,
): Promise<void> {
  await reserveAttempt(tx, tooHighKey(row), DAY_MINUTES);
  await writeAudit(tx, meta, {
    actor,
    action: "cash.refund_too_high",
    entity: { id: row.number, label: row.number },
    isPrivate: true,
    after: { amount: refund },
  });
}

/** كأي اتفاق على قسم يرجع. فإذا أُلغي التسليم بعدها عُرف مبلغها الأول وما أخذه الزبون */
const saveAgreement = async (
  tx: Tx,
  { id, fullName }: Actor,
  row: ShipmentRow,
  asked: { requestId: string; refund: number; note: string; back: ComesBack },
): Promise<AmountRow> => {
  const now = new Date();
  const { requestId, refund, note, back } = asked;
  return onlyRow(
    await elevated(tx, () =>
      tx
        .insert(amountRequests)
        .values({
          ...{ requestId, note, ...backColumns(back), shipmentId: row.id },
          ...{ before: row.codAmount, after: row.codAmount - refund },
          ...{ askedBy: id, askedByName: fullName, ownerFrom: now, ownerOnly: false },
          // يسمح التاجر أن يأخذ الزبون قسماً، وبلا هذا الإذن لا نصل هنا
          ...{ status: "approved", way: "rule", answeredAt: now },
        })
        .returning(),
    ),
  );
};

const partOf = (tx: Tx, { id }: ShipmentRow): Promise<string> =>
  elevated(tx, async () => {
    const parts = await tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(eq(shipments.splitFromId, id))
      .orderBy(desc(shipments.id))
      .limit(1);
    return onlyRow(parts).number;
  });
