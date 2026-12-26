/** كشوف العد كما يراها الفرع والمندوب والتاجر */
import {
  type HandoverItem,
  type HandoverListQuery,
  type HandoverRow,
  type OwnHandover,
  type OwnHandoverItem,
  type OwnHandoverRow,
  objectionEnds,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, lt, notExists, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  areas,
  handoverItems,
  handovers,
  merchants,
  pickupChecks,
  shipments,
  stores,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches, sameStore } from "../../lib/scope.ts";
import { IS_OPEN_FILE } from "./handover-file.ts";
import { PARCEL, parcelOf } from "./own-parcels.ts";
import { asideOf } from "./pickup-checks.ts";

const counted = (condition: SQL) =>
  sql<number>`(select count(*)::int from ${handoverItems}
    where ${handoverItems.handoverId} = ${handovers.id} and ${condition})`;
const COUNTS = {
  count: counted(sql`true`),
  notReceived: counted(sql`${handoverItems.flaw} = 'not_received'`),
  flawed: counted(sql`${handoverItems.flaw} <> 'not_received'`),
};

/** النطاق في الشرط. واسم التاجر يُقرأ بصلاحية النظام، فالمندوب لا يفتح ملفه */
export async function readHandovers(
  tx: Tx,
  where: SQL | undefined,
  limit: number,
): Promise<HandoverRow[]> {
  const rows = await elevated(tx, () =>
    tx
      .select({
        row: handovers,
        ...COUNTS,
        merchantName: merchants.name,
        storeName: stores.name,
        branchName: branchNameOf(handovers.branchId),
      })
      .from(handovers)
      .innerJoin(merchants, eq(merchants.id, handovers.merchantId))
      .leftJoin(stores, eq(stores.id, handovers.storeId))
      .where(where)
      .orderBy(desc(handovers.id))
      .limit(limit),
  );
  return rows.map(({ row, ...rest }) => ({
    ...rest,
    id: row.id,
    kind: row.kind,
    status: row.status,
    merchantId: row.merchantId,
    storeId: row.storeId,
    branchId: row.branchId,
    courierId: row.courierId,
    courierName: row.courierName,
    openedByName: row.openedByName,
    openedAt: row.openedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    confirmedByName: row.confirmedByName,
    byApp: row.status === "done" ? row.confirmedByMember !== null : null,
    note: row.note,
  }));
}

export function listHandovers(
  db: Db,
  actor: Actor,
  { view, kind, branchId, merchantId, cursor }: HandoverListQuery,
  size = PAGE,
) {
  const where = and(
    inBranches(actor, handovers.branchId),
    view === "open" ? IS_OPEN_FILE : inArray(handovers.status, ["done", "cancelled"]),
    kind && eq(handovers.kind, kind),
    branchId === undefined ? undefined : eq(handovers.branchId, branchId),
    merchantId === undefined ? undefined : eq(handovers.merchantId, merchantId),
    cursor === undefined ? undefined : lt(handovers.id, cursor),
  );
  return db.asActor(actor, async (tx) =>
    pageOf(await readHandovers(tx, where, size + 1), ({ id }) => id, size),
  );
}

const WRITTEN = sql`${shipments.codAmount}`.mapWith(Number) as SQL<number>;

const itemsOf = async <Amount extends number | null>(
  tx: Tx,
  handoverId: number,
  amount: SQL<Amount>,
) =>
  elevated(tx, () =>
    tx
      .select({
        ...{ ...PARCEL, codAmount: amount },
        ...{ flaw: handoverItems.flaw, note: handoverItems.note },
      })
      .from(handoverItems)
      .innerJoin(shipments, eq(shipments.id, handoverItems.shipmentId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(eq(handoverItems.handoverId, handoverId))
      .orderBy(asc(shipments.id)),
  );
export const ownItemsOf = async (tx: Tx, handoverId: number): Promise<OwnHandoverItem[]> =>
  (await itemsOf(tx, handoverId, WRITTEN)).map(({ codAmount, flaw, note, ...parcel }) => ({
    ...parcelOf(parcel),
    ...{ codAmount, flaw, note },
  }));

/** جاهزة في المكان نفسه ولم تُمسح */
const LEFT_MOST = 200;
async function leftBehind(
  tx: Tx,
  { merchantId, storeId }: { merchantId: number; storeId: number | null },
): Promise<OwnHandoverItem[]> {
  const isAside = tx
    .select({ one: sql`1` })
    .from(pickupChecks)
    .where(and(eq(pickupChecks.shipmentId, shipments.id), pickupChecks.isOpen));
  const inOpenFile = tx
    .select({ one: sql`1` })
    .from(handoverItems)
    .where(and(eq(handoverItems.shipmentId, shipments.id), eq(handoverItems.isOpen, true)));
  const rows = await elevated(tx, () =>
    tx
      .select({ ...PARCEL, codAmount: WRITTEN })
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(
        and(
          eq(shipments.merchantId, merchantId),
          eq(shipments.status, "new"),
          sameStore(shipments.storeId, storeId),
          notExists(inOpenFile),
          notExists(isAside),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(LEFT_MOST),
  );
  return rows.map(({ codAmount, ...parcel }) => ({
    ...parcelOf(parcel),
    ...{ codAmount, flaw: null, note: null },
  }));
}

/** ما لم يُمسح يهم المندوب والتاجر وهما يعدّان، لا بعد أن ينتهيا */
const leftIn = async (tx: Tx, row: HandoverRow) =>
  row.kind === "pickup" && row.endedAt === null ? leftBehind(tx, row) : [];

/** الموظف لا يرى مبلغ ما سُلّم من الكشف ولم يُعدّ نقده */
export const itemsFor = async (tx: Tx, actor: Actor, row: HandoverRow) => ({
  items: (await itemsOf(tx, row.id, visibleAmount(actor))) satisfies HandoverItem[],
  left: await leftIn(tx, row),
  aside: await asideOf(tx, row.id),
});
export const ownHandover = async (tx: Tx, row: HandoverRow): Promise<OwnHandover> => ({
  ...ownRow(row),
  items: await ownItemsOf(tx, row.id),
  left: await leftIn(tx, row),
});

export const ownRow = (row: HandoverRow): OwnHandoverRow => ({
  id: row.id,
  kind: row.kind,
  status: row.status,
  storeName: row.storeName,
  courierName: row.courierName,
  count: row.count,
  at: row.endedAt ?? row.openedAt,
  confirmedByName: row.confirmedByName,
  byApp: row.byApp,
  objectBy: objectBy(row),
});

/** راجع أُكد باسم كُتب، وما زال لصاحبه أن يعترض عليه */
function objectBy({ kind, byApp, endedAt }: HandoverRow): string | null {
  if (kind !== "return" || byApp !== false || endedAt === null) return null;
  const ends = objectionEnds(new Date(endedAt));
  return ends > new Date() ? ends.toISOString() : null;
}
