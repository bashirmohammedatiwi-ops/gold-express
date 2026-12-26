/** شحنة جاءت من النظام القديم: ما دُفع عنها هناك يلتقي بما يستحق عنها هنا، فلا تُدفع ولا تُحسب مرتين */
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, movedShipments } from "../../db/schema/index.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { openShipmentCase } from "../cases/shipment-cases.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

const movedOf = async (tx: Tx, { id, oldNumber }: ShipmentRow) =>
  oldNumber === null
    ? undefined
    : (
        await elevated(tx, () =>
          tx.select().from(movedShipments).where(eq(movedShipments.shipmentId, id)),
        )
      )[0];

/** حُسبت أجرة رجوعها في القديم */
export const wasReturnCharged = async (tx: Tx, row: ShipmentRow): Promise<boolean> =>
  (await movedOf(tx, row))?.returnFeeCharged ?? false;

/**
 * الخصم عما دُفع قبل تسليمه ينتظر شحنته: إذا انتهت يُخصم، وإذا عادت مفتوحة ينتظر من جديد.
 * وإذا لم يوقّع التاجر عليه، يتوقف مالها هي عند تسليمها حتى تقرر الإدارة.
 */
export async function followOldDue(
  tx: Tx,
  { type, actor, after }: ShipmentHappening,
  now: "ended" | "open",
): Promise<void> {
  const { oldNumber, merchantId } = after;
  if (oldNumber === null) return;
  await elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({ waitsFor: now === "ended" ? null : "shipment" })
      .where(
        and(
          eq(merchantDues.oldNumber, oldNumber),
          eq(merchantDues.merchantId, merchantId),
          isNull(merchantDues.voidAt),
          isNull(merchantDues.paidAt),
          isNull(merchantDues.payoutId),
        ),
      ),
  );
  if (type !== "deliver" && type !== "force_deliver") return;
  const note = (await movedOf(tx, after))?.maybePaid;
  if (note) await openShipmentCase(tx, after, { kind: "moved_paid", actor, note });
}
