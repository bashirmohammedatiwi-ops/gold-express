/** ما في الكشف من شحنات: إضافتها بعد فحصها، وخروجها إذا تحركت بغير طريقه */
import { type HandoverKind, REFUSAL_LABELS, refusal } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { handoverItems, type handovers, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { refuse } from "../scans/find-parcel.ts";
import { operatorOf } from "../shipments/operator.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

export type HandoverFile = typeof handovers.$inferSelect;

/** ما يُنفذ على كل شحنة عندما يؤكد التاجر العدد */
export const OPERATION_OF = {
  pickup: "pick_up",
  return: "return_to_merchant",
} as const satisfies Record<HandoverKind, string>;

/** راجع خرج من المخزن إلى تاجره ولم يؤكده بعد، فليس على الرف */
export const IS_ON_ITS_WAY_BACK = sql<boolean>`exists (select 1 from ${handoverItems}
  where ${handoverItems.shipmentId} = ${shipments.id} and ${handoverItems.isOpen})`;

const openItem = (shipmentId: number) =>
  and(eq(handoverItems.shipmentId, shipmentId), eq(handoverItems.isOpen, true));

export async function assertMayMove(
  tx: Tx,
  actor: Actor,
  kind: HandoverKind,
  row: ShipmentRow,
): Promise<void> {
  const refused = refusal(OPERATION_OF[kind], await operatorOf(tx, actor), row);
  if (refused) throw new AppError(409, refused, REFUSAL_LABELS[refused]);
}

/** الشحنة مقفلة. تُفحص شروط انتقالها الآن، فلا يؤكد التاجر عدداً يُرفض بعده */
export async function addItem(tx: Tx, actor: Actor, file: HandoverFile, row: ShipmentRow) {
  if (row.merchantId !== file.merchantId) throw refuse("other_merchant");
  if (row.storeId !== file.storeId) throw refuse("other_store");
  await assertMayMove(tx, actor, file.kind, row);
  await elevated(tx, async () => {
    const [open] = await tx.select().from(handoverItems).where(openItem(row.id));
    if (open) throw refuse(open.handoverId === file.id ? "already_scanned" : "in_handover");
    await tx.insert(handoverItems).values({ handoverId: file.id, shipmentId: row.id });
  });
}

/** مُسحت بالخطأ. يخرجها من كشفه هو، لا من كشف غيره */
export async function takeOut(tx: Tx, handoverId: number, shipmentId: number): Promise<void> {
  const { rowCount } = await elevated(tx, () =>
    tx
      .delete(handoverItems)
      .where(and(openItem(shipmentId), eq(handoverItems.handoverId, handoverId))),
  );
  if (!rowCount) throw new AppError(409, "not_in_handover", "هذه الشحنة ليست في كشفك");
}

/** تحركت الشحنة بغير طريق كشفها. ما انتهى كشفه لا يتغير */
const removeItem = (tx: Tx, shipmentId: number) =>
  elevated(tx, () => tx.delete(handoverItems).where(openItem(shipmentId)));

/** بترتيب القفل المعتمد، لتنفيذ العملية عليها كلها */
export const lockItems = (tx: Tx, handoverId: number) =>
  elevated(tx, () =>
    tx
      .select({ row: shipments })
      .from(shipments)
      .innerJoin(handoverItems, eq(handoverItems.shipmentId, shipments.id))
      .where(and(eq(handoverItems.handoverId, handoverId), eq(handoverItems.isOpen, true)))
      .orderBy(asc(shipments.id))
      .for(SHIPMENT_LOCK, { of: shipments }),
  );

/** ألغاها التاجر، أو أدخلها المخزن، أو أُعيد إرسالها قبل أن يُؤكد الكشف */
export async function followHandover(tx: Tx, { type, before, after }: ShipmentHappening) {
  if (before === null || type === "pick_up" || type === "return_to_merchant") return;
  const hasMoved = before.status !== after.status || before.direction !== after.direction;
  if (hasMoved) await removeItem(tx, after.id);
}
