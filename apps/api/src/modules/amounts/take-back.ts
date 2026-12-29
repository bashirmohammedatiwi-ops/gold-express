/** أرجع الزبون قطعة بعد أن سُلّمت: تصير الشحنة جزئية، والقطعة راجعاً في المخزن، وثمنها يعود إليه */
import type { ComesBack, TakeBackBody, TakeBackOffer } from "@dahab/shared";
import { and, desc, eq } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { amountRequests, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { refunderOf, refundPiece } from "../money/piece-refund.ts";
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

/** رقم الراجع. الطلب نفسه مرة ثانية يعيد رقمه ولا يفعل شيئاً */
export const takeBack = (
  db: Db,
  operations: OperationsService,
  actor: Actor,
  number: string,
  { requestId, refund, by, note, ...what }: TakeBackBody,
): Promise<{ part: string }> =>
  db.asActor(actor, async (tx) => {
    const asked = { id: requestId, operation: "take_back", number } as const;
    const isRepeated = (await claimRequest(tx, { actorId: actor.id }, asked)) !== null;
    const row = await lockShipment(tx, actor, number);
    if (isRepeated) return { part: await partOf(tx, row) };
    await operations.assertAllowed(tx, actor, row, "take_back");
    if (refund > row.codAmount) throw invalidField("refund", "أكثر من مبلغها");
    if (refund === 0 && row.codAmount > 0) throw invalidField("refund", "اكتب ما يعود إلى الزبون");
    const back: ComesBack = { kind: "partial", ...what };
    await assertMakesSense(tx, row, row.codAmount - refund, back);
    if (refund > 0) await refundPiece(tx, row, { amount: refund, by, actor, note });
    const agreed = await saveAgreement(tx, actor, row, { requestId, refund, note, back });
    await operations.takePieceBack(tx, actor, row, agreed, note);
    await completeRequest(tx, requestId, row.id);
    return { part: await partOf(tx, row) };
  });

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
