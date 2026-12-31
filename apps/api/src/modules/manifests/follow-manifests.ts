/**
 * كشوف التوزيع تُكتب من حركة الشحنة نفسها، فلا يكتبها أحد ولا ينساها.
 * ما يُمسح لمندوب يدخل كشفه المفتوح، ويُختم الكشف حين يوافق عليه ويخرج. ما يأخذه بعدها كشف جديد.
 */
import { isoDayOf, type ManifestEnding } from "@dahab/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { courierManifests, manifestItems } from "../../db/schema/index.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { holdCourier } from "../courier-days/duty.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

const openOf = (courierId: string) =>
  and(eq(courierManifests.courierId, courierId), isNull(courierManifests.leftAt));

/** خرج بقائمته، أو أُقفل يومه. ما لم يُفتح له كشف لا شيء يُختم */
export async function leaveWithManifest(tx: Tx, courierId: string, at: Date): Promise<void> {
  await elevated(tx, () =>
    tx.update(courierManifests).set({ leftAt: at }).where(openOf(courierId)),
  );
}

/** كشفه المفتوح اليوم، أو جديد. ما بقي مفتوحاً من يوم مضى يُختم */
async function openManifest(
  tx: Tx,
  courierId: string,
  { after, at }: ShipmentHappening,
): Promise<number> {
  const day = isoDayOf(at);
  const [open] = await tx
    .select({ id: courierManifests.id, day: courierManifests.day })
    .from(courierManifests)
    .where(openOf(courierId));
  if (open?.day === day) return open.id;
  if (open) await leaveWithManifest(tx, courierId, at);
  const { id } = onlyRow(
    await tx
      .insert(courierManifests)
      .values({
        ...{ courierId, courierName: after.holderName ?? "مندوب" },
        ...{ branchId: after.currentBranchId, day, openedAt: at },
      })
      .returning({ id: courierManifests.id }),
  );
  return id;
}

/** آخر كشف فيه هذه الشحنة */
async function lastItem(tx: Tx, shipmentId: number, courierId?: string) {
  const [item] = await tx
    .select({
      manifestId: manifestItems.manifestId,
      ending: manifestItems.ending,
      leftAt: courierManifests.leftAt,
    })
    .from(manifestItems)
    .innerJoin(courierManifests, eq(courierManifests.id, manifestItems.manifestId))
    .where(
      and(
        eq(manifestItems.shipmentId, shipmentId),
        courierId === undefined ? undefined : eq(courierManifests.courierId, courierId),
      ),
    )
    .orderBy(desc(manifestItems.manifestId))
    .limit(1);
  return item;
}

/** ما لا كشف له جاء قبل وجود الكشوف، أو لم يخرج به: قسم راجع أخذه من الزبون */
async function end(
  tx: Tx,
  { after, at }: ShipmentHappening,
  ending: ManifestEnding | null,
  courierId?: string,
): Promise<void> {
  const item = await lastItem(tx, after.id, courierId);
  if (!item) return;
  const its = and(
    eq(manifestItems.manifestId, item.manifestId),
    eq(manifestItems.shipmentId, after.id),
  );
  // مُسحت له بالخطأ ثم أُخرجت قبل أن يغادر
  if (item.leftAt === null && (ending === "returned" || ending === "moved")) {
    await tx.delete(manifestItems).where(its);
    return;
  }
  await tx
    .update(manifestItems)
    .set({ ending, endedAt: ending && at })
    .where(its);
}

const isWithCourier = (row: ShipmentRow | null): row is ShipmentRow =>
  row?.status === "out_for_delivery" && row.holderType === "courier";

function endingOf({ status }: ShipmentRow): ManifestEnding {
  if (status === "delivered" || status === "partially_delivered") return "delivered";
  if (status === "lost") return "lost";
  return status === "out_for_delivery" ? "moved" : "returned";
}

export async function followManifests(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, before, after } = happening;
  if (!before) return;
  // أُلغي تسليمها فتعود إلى كشفها السابق حتى إن لم تكن مع مندوب الآن.
  if (type === "correct_delivery") return elevated(tx, () => end(tx, happening, null));
  if (type === "cancel_delivery") return elevated(tx, () => end(tx, happening, "returned"));
  const from = isWithCourier(before);
  const to = isWithCourier(after);
  if (!from && !to) return;
  if (from && to && before.holderUserId === after.holderUserId) return;
  await elevated(tx, async () => {
    if (from) await end(tx, happening, endingOf(after), before.holderUserId ?? undefined);
    if (!to || after.holderUserId === null) return;
    await holdCourier(tx, after.holderUserId);
    const manifestId = await openManifest(tx, after.holderUserId, happening);
    const values = { manifestId, shipmentId: after.id, addedAt: happening.at };
    await tx
      .insert(manifestItems)
      .values(values)
      .onConflictDoUpdate({
        target: [manifestItems.manifestId, manifestItems.shipmentId],
        set: { ending: null, endedAt: null },
      });
  });
}
