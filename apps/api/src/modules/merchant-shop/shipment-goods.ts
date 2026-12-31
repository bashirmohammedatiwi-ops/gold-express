/** ما اختاره التاجر من بضاعته لطلب واحد: يُكتب نصه في وصف الشحنة، ويبقى ليُعدَّل كما اختير */
import { GOODS_TEXT_MAX, goodsText, type OwnShipment } from "@dahab/shared";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantGoods, shipmentGoods } from "../../db/schema/index.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

type Lines = OwnShipment["goods"];

/** بترتيب اختياره. المخفية تبقى في طلب هي فيه ولا تُختار لغيره، ولا تُختار بضاعة غيره */
export async function pickGoods(
  tx: Tx,
  { merchantId }: Member,
  asked: readonly { goodId: number; count: number }[],
  editing?: ShipmentRow,
): Promise<{ lines: Lines; text: string }> {
  if (asked.length === 0) return { lines: [], text: "" };
  const alreadyIn = editing
    ? tx
        .select({ id: shipmentGoods.goodId })
        .from(shipmentGoods)
        .where(eq(shipmentGoods.shipmentId, editing.id))
    : [];
  const known = await tx
    .select({ id: merchantGoods.id, name: merchantGoods.name })
    .from(merchantGoods)
    .where(
      and(
        eq(merchantGoods.merchantId, merchantId),
        or(eq(merchantGoods.isActive, true), inArray(merchantGoods.id, alreadyIn)),
        inArray(
          merchantGoods.id,
          asked.map(({ goodId }) => goodId),
        ),
      ),
    );
  const lines = asked.map(({ goodId, count }) => {
    const good = known.find(({ id }) => id === goodId);
    if (!good) throw invalidField("goods", "بضاعة غير موجودة أو مخفية. حدّث القائمة");
    return { goodId, name: good.name, count };
  });
  const text = goodsText(lines);
  if (text.length > GOODS_TEXT_MAX) {
    throw invalidField("goods", "أنواع كثيرة لا يسعها الملصق. قسّمها على طلبين");
  }
  return { lines, text };
}

export async function putGoods(
  tx: Tx,
  { id: shipmentId, merchantId }: Pick<ShipmentRow, "id" | "merchantId">,
  lines: Lines,
  operation: "create" | "edit",
): Promise<void> {
  if (operation === "edit")
    await tx.delete(shipmentGoods).where(eq(shipmentGoods.shipmentId, shipmentId));
  if (lines.length === 0) return;
  await tx
    .insert(shipmentGoods)
    .values(lines.map((line, position) => ({ shipmentId, merchantId, ...line, position })));
}

/** فارغة إذا غيّر أحد وصف الشحنة بعدها، فلا يُعرض ما لم يعد عليها */
export async function goodsOf(
  tx: Tx,
  { id, description }: Pick<ShipmentRow, "id" | "description">,
): Promise<Lines> {
  if (description === null) return [];
  const lines = await tx
    .select({ goodId: shipmentGoods.goodId, name: shipmentGoods.name, count: shipmentGoods.count })
    .from(shipmentGoods)
    .where(eq(shipmentGoods.shipmentId, id))
    .orderBy(asc(shipmentGoods.position));
  return goodsText(lines) === description ? lines : [];
}
