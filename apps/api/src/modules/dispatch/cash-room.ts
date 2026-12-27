/**
 * كم يستطيع المندوب أن يقبض بعد قبل أن يصل حد نقده.
 * المشرف يشهد على عدّ نقده، فلا يرى مبلغاً: يعرف فقط أنه وصل الحد.
 */
import { balanceOf } from "@dahab/shared";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { accounts, courierSetups, shipments } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";

/** نقده الآن، ومبالغ ما معه، ومبالغ ما وُزع عليه */
export async function cashRooms(
  tx: Tx,
  branchId: number,
  ids: readonly string[],
): Promise<Map<string, number>> {
  const { rules } = await workplaceOf(tx, branchId);
  const rooms = new Map(ids.map((id) => [id, rules.courierCashLimit]));
  if (ids.length === 0) return rooms;
  const lowered = await tx
    .select({ id: courierSetups.courierId, limit: courierSetups.cashLimit })
    .from(courierSetups)
    .where(and(inArray(courierSetups.courierId, [...ids]), isNotNull(courierSetups.cashLimit)));
  // خُفض حد الفرع بعده، فالأقل هو الذي يسري
  for (const { id, limit } of lowered) {
    rooms.set(id, Math.min(limit ?? rules.courierCashLimit, rules.courierCashLimit));
  }
  const take = (id: string | null, amount: number) => {
    if (id !== null) rooms.set(id, (rooms.get(id) ?? 0) - amount);
  };
  const inHand = await elevated(tx, () =>
    tx
      .select({ id: accounts.userId, balance: accounts.balance })
      .from(accounts)
      .where(and(eq(accounts.kind, "courier_cash"), inArray(accounts.userId, [...ids]))),
  );
  for (const { id, balance } of inHand) take(id, balanceOf("courier_cash", balance));

  // ما خرج معه، وما ينتظره في المخزن
  const his = sql<string>`coalesce(${shipments.plannedCourierId}, ${shipments.holderUserId})`;
  const toCollect = await tx
    .select({ id: his, amount: sql<number>`sum(${shipments.codAmount})::float8` })
    .from(shipments)
    .where(
      or(
        inArray(shipments.plannedCourierId, [...ids]),
        and(
          eq(shipments.currentBranchId, branchId),
          eq(shipments.status, "out_for_delivery"),
          inArray(shipments.holderUserId, [...ids]),
        ),
      ),
    )
    .groupBy(his);
  for (const { id, amount } of toCollect) take(id, amount);
  return rooms;
}

/** كم من أول هذه الشحنات يتسع له نقده */
export function fitting(amounts: readonly number[], cashRoom: number): number {
  let left = cashRoom;
  const over = amounts.findIndex((amount) => {
    left -= amount;
    return left < 0;
  });
  return over === -1 ? amounts.length : over;
}
