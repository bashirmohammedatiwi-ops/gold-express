/** طلبات الاستلام كما يراها الفرع والمندوب */
import type { Pickup, PickupListQuery } from "@dahab/shared";
import { and, asc, desc, eq, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { handoverItems, merchants, pickups, shipments, stores } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, IS_READY, inBranches } from "../../lib/scope.ts";

/** ما سيأخذه من هذا المكان. ما أبقاه التاجر عنده ليس منه */
const READY = sql<number>`(select count(*)::int from ${shipments}
  where ${shipments.merchantId} = ${pickups.merchantId} and ${IS_READY}
    and ${shipments.storeId} is not distinct from ${pickups.storeId})`;
const TAKEN = sql<number>`(select count(*)::int from ${handoverItems}
  where ${handoverItems.handoverId} = ${pickups.handoverId})`;

const COLUMNS = {
  row: pickups,
  merchantName: merchants.name,
  merchantPhone: merchants.phone,
  storeName: stores.name,
  address: sql<string | null>`coalesce(${stores.address}, ${merchants.address})`,
  branchName: branchNameOf(pickups.branchId),
  count: sql<number>`case when ${pickups.endedAt} is null then ${READY} else ${TAKEN} end`,
};

/** النطاق فُحص في الشرط. وبيانات التاجر تُقرأ بصلاحية النظام، فالمندوب لا يفتح ملفه */
export async function readPickups(
  tx: Tx,
  where: SQL | undefined,
  order: SQL[],
  limit: number,
): Promise<Pickup[]> {
  const rows = await elevated(tx, () =>
    tx
      .select(COLUMNS)
      .from(pickups)
      .innerJoin(merchants, eq(merchants.id, pickups.merchantId))
      .leftJoin(stores, eq(stores.id, pickups.storeId))
      .where(where)
      .orderBy(...order)
      .limit(limit),
  );
  return rows.map(({ row, ...names }) => ({
    ...names,
    id: row.id,
    merchantId: row.merchantId,
    storeId: row.storeId,
    branchId: row.branchId,
    day: row.day,
    part: row.part,
    note: row.note,
    status: row.status,
    isLate: row.endedAt === null && row.dueAt < new Date(),
    courierId: row.courierId,
    courierName: row.courierName,
    missed: row.missed,
    askedByName: row.askedByName,
    askedAt: row.askedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    handoverId: row.handoverId,
  }));
}

/** المفتوحة بالأقرب موعداً، فالمتأخرة أولاً. ولا تتجاوز طلباً لكل متجر، فتُعرض دفعة واحدة */
const OPEN_MOST = 500;

export function listPickups(
  db: Db,
  actor: Actor,
  { view, branchId, cursor }: PickupListQuery,
  size = PAGE,
) {
  const mine = and(
    inBranches(actor, pickups.branchId),
    branchId === undefined ? undefined : eq(pickups.branchId, branchId),
  );
  return db.asActor(actor, async (tx) => {
    if (view === "closed") {
      const before = cursor === undefined ? undefined : lt(pickups.id, cursor);
      const where = and(mine, isNotNull(pickups.endedAt), before);
      const rows = await readPickups(tx, where, [desc(pickups.id)], size + 1);
      return pageOf(rows, ({ id }) => id, size);
    }
    const late = view === "late" ? lt(pickups.dueAt, new Date()) : undefined;
    const where = and(mine, isNull(pickups.endedAt), late);
    const items = await readPickups(tx, where, [asc(pickups.dueAt), asc(pickups.id)], OPEN_MOST);
    return { items, nextCursor: null };
  });
}
