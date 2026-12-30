/**
 * كم يستطيع المندوب أن يقبض بعد قبل أن يصل حد نقده.
 * المشرف يشهد على عدّ نقده، فلا يرى مبلغاً: يعرف فقط أنه وصل الحد.
 */
import { balanceOf } from "@dahab/shared";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { accounts, courierSetups, shipments } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";

/** ما بقي لكل مندوب حتى حد نقده. من يعمل تحت مندوب يشاركه حداً واحداً، فالنقد كله على الرئيسي */
export interface CashRooms {
  of: (courierId: string) => number;
  take: (courierId: string, amount: number) => void;
}

/** نقده الآن، ومبالغ ما معه، ومبالغ ما وُزع عليه، ومعها ما عند كل من تحته */
export async function cashRooms(
  tx: Tx,
  branchId: number,
  ids: readonly string[],
): Promise<CashRooms> {
  const { rules } = await workplaceOf(tx, branchId);
  const setups = await setupsAround(tx, ids);
  const mains = new Map(setups.map(({ id, mainId }) => [id, mainId ?? id]));
  const owner = (id: string) => mains.get(id) ?? id;
  const owners = [...new Set(ids.map(owner))];
  const all = [...new Set([...owners, ...ids, ...setups.map(({ id }) => id)])];
  const limits = new Map(setups.map(({ id, limit }) => [id, limit]));
  const rooms = new Map(
    owners.map((id) => [
      id,
      // خُفض حد الفرع بعده، فالأقل هو الذي يسري
      Math.min(limits.get(id) ?? rules.courierCashLimit, rules.courierCashLimit),
    ]),
  );
  const take = (id: string, amount: number) =>
    void rooms.set(owner(id), (rooms.get(owner(id)) ?? 0) - amount);
  const view = { take, of: (id: string) => rooms.get(owner(id)) ?? 0 };
  if (all.length === 0) return view;
  const inHand = await elevated(tx, () =>
    tx
      .select({ id: accounts.userId, balance: accounts.balance })
      .from(accounts)
      .where(and(eq(accounts.kind, "courier_cash"), inArray(accounts.userId, all))),
  );
  for (const { id, balance } of inHand) if (id) take(id, balanceOf("courier_cash", balance));

  // ما خرج معه، وما ينتظره في المخزن
  const his = sql<string>`coalesce(${shipments.plannedCourierId}, ${shipments.holderUserId})`;
  const toCollect = await tx
    .select({ id: his, amount: sql<number>`sum(${shipments.codAmount})::float8` })
    .from(shipments)
    .where(
      or(
        inArray(shipments.plannedCourierId, all),
        and(
          eq(shipments.currentBranchId, branchId),
          eq(shipments.status, "out_for_delivery"),
          inArray(shipments.holderUserId, all),
        ),
      ),
    )
    .groupBy(his);
  for (const { id, amount } of toCollect) take(id, amount);
  return view;
}

/** إعدادهم، وإعداد من فوق كل منهم ومن تحته */
async function setupsAround(tx: Tx, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const list = [...ids];
  const mains = tx
    .select({ id: courierSetups.mainCourierId })
    .from(courierSetups)
    .where(and(inArray(courierSetups.courierId, list), isNotNull(courierSetups.mainCourierId)));
  return tx
    .select({
      id: courierSetups.courierId,
      mainId: courierSetups.mainCourierId,
      limit: courierSetups.cashLimit,
    })
    .from(courierSetups)
    .where(
      or(
        inArray(courierSetups.courierId, list),
        inArray(courierSetups.mainCourierId, list),
        inArray(courierSetups.courierId, mains),
        inArray(courierSetups.mainCourierId, mains),
      ),
    );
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
