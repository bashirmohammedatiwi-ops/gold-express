/**
 * ما أعاده الزبون عند التسليم: قسم لم يأخذه، أو ما بدّله. يصير شحنة راجعة برقم الأصل وترتيبها،
 * بعهدة من سلّمها، مندوباً أو شركة، وتمشي طريق كل راجع حتى يستلمها التاجر. لا أجرة عليها ولا مبلغ فيها.
 */
import { type ComesBack, partNumber, shipmentValue } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import { newTrackingToken } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import { comesBackOf, wholeBefore } from "../amounts/comes-back.ts";
import { closeMissing } from "../cases/shipment-cases.ts";
import { NO_REASON } from "../reasons/reason-of.ts";
import {
  recordEvent,
  type ShipmentPatch,
  type ShipmentRow,
  type Signature,
} from "./shipment-row.ts";

type Delivered = Pick<ShipmentHappening, "at"> & {
  signed: Signature;
  /** قبل تسليمها، وهي بعهدة من سلّمها */
  before: ShipmentRow;
};

export async function splitOff(
  tx: Tx,
  { at, signed, before }: Delivered,
  agreed: AmountRow,
  /** أين هو الآن، إذا لم يبق بعهدة من سلّمها */
  where: ShipmentPatch = {},
): Promise<void> {
  const back = comesBackOf(agreed);
  if (!back) throw new Error(`${before.number} has nothing to bring back`);
  const { id, createdAt: _, statusChangedAt: _changed, ...row } = before;
  const part = await elevated(tx, async () => {
    const order = (await tx.$count(shipments, eq(shipments.splitFromId, id))) + 1;
    return onlyRow(
      await tx
        .insert(shipments)
        .values({
          ...row,
          number: partNumber(row.number, order),
          trackingToken: newTrackingToken(),
          splitFromId: id,
          ...{ reference: null, orderNumber: null, parcelNo: null, parcelCount: null },
          description: back.what,
          wholeAmount: null,
          pieces: back.pieces,
          notes: null,
          codAmount: 0,
          declaredValue: worthOf(back, agreed, before),
          ...(row.fee !== null && { fee: 0, destinationShare: 0 }),
          direction: "return",
          returnDecidedAt: at,
          ...{ attemptFailedAt: null, notReachedAt: null, notReachedDays: 0 },
          ...{ ...NO_REASON, postponedTo: null, addressFailedAt: null },
          createdAt: at,
          ...where,
        })
        .returning(),
    );
  });
  await recordEvent(tx, part, {
    ...{ at, type: "split", ...signed },
    details: { from: row.number, courier: part.holderName ?? row.carrierName },
  });
}

/** لتعويضه إذا ضاع في طريقه: ثمن ما لم يأخذه الزبون، وفي التبديل قيمة ما أخذه بدله */
function worthOf(back: ComesBack, agreed: AmountRow, row: ShipmentRow): number | null {
  const unpaid = (row.wholeAmount ?? agreed.before) - agreed.after;
  return back.kind === "partial" && unpaid > 0 ? unpaid : shipmentValue(row) || null;
}

/** أُلغي تسليم الأصل، فيعود إليها ما رجع منها. بعد أن غادر الفرع لا يعود وحده */
export async function rejoin(tx: Tx, { at, signed, before }: Delivered): Promise<void> {
  const wholeAmount = await wholeBefore(tx, before.id);
  await elevated(tx, () =>
    tx.update(shipments).set({ wholeAmount }).where(eq(shipments.id, before.id)),
  );
  const parts = await elevated(tx, () =>
    tx.select().from(shipments).where(eq(shipments.splitFromId, before.id)).for("no key update"),
  );
  for (const part of parts) {
    if (part.status === "cancelled") continue;
    await closeMissing(tx, part.id);
    const isHere =
      part.status === "out_for_delivery" ||
      (part.status === "at_warehouse" && part.currentBranchId === before.currentBranchId);
    if (!isHere) {
      const text = `ما رجع منها (${part.number}) غادر الفرع. افتح تذكرة لتصحيح المبلغ وحده`;
      throw new AppError(409, "part_has_left", text);
    }
    const [cancelled] = await elevated(tx, () =>
      tx
        .update(shipments)
        .set({
          ...{ status: "cancelled", statusChangedAt: at, holderType: "none" },
          ...{ holderUserId: null, holderName: null, stationId: null, returnDecidedAt: null },
        })
        .where(eq(shipments.id, part.id))
        .returning(),
    );
    await recordEvent(tx, onlyRow(cancelled ? [cancelled] : []), {
      ...{ at, type: "cancel", ...signed },
      note: `أُلغي تسليم ${before.number}، فعادت معها`,
    });
  }
}
