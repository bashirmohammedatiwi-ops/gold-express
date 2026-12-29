/** قراءة كشوف التوزيع: للفرع، وللمندوب كشوفه وحده */
import {
  type Manifest,
  type ManifestFile,
  type ManifestFilters,
  maskPhone,
  type OwnManifestFile,
  toLatinDigits,
} from "@dahab/shared";
import { and, asc, desc, eq, lt, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  areas,
  courierManifests,
  manifestItems,
  merchants,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { idsNumbered } from "../shipments/shipment-paths.ts";

/** مجموعة واحدة لا شرط «أو»، فيبدأ البحث من فهرسه ولا يمر على كل الكشوف */
function named(q: string): SQL {
  const text = toLatinDigits(q).trim();
  const own = /^\d{1,9}$/.test(text) ? sql`select ${Number(text)}::integer union ` : sql``;
  return sql`${courierManifests.id} in (${own}
    select ${manifestItems.manifestId} from ${manifestItems}
    where ${manifestItems.shipmentId} in ${idsNumbered(q)})`;
}

const matching = ({ branchId, courierId, q, day }: ManifestFilters) => [
  branchId === undefined ? undefined : eq(courierManifests.branchId, branchId),
  courierId === undefined ? undefined : eq(courierManifests.courierId, courierId),
  day === undefined ? undefined : eq(courierManifests.day, day),
  q === undefined ? undefined : named(q),
];

/** الفارغ كشف مُسح فيه ما أُخرج قبل أن يغادر. رقمه محجوز لما يُمسح له بعدها، ولا يُعرض */
async function read(tx: Tx, where: SQL | undefined, limit: number): Promise<Manifest[]> {
  const { ending } = manifestItems;
  const counts = tx
    .select({
      count: sql<number>`count(*)::int`.as("count"),
      delivered: sql<number>`count(*) filter (where ${ending} = 'delivered')::int`.as("delivered"),
      returned: sql<number>`count(*) filter (where ${ending} = 'returned')::int`.as("returned"),
      gone: sql<number>`count(*) filter (where ${ending} in ('moved', 'lost'))::int`.as("gone"),
      left: sql<number>`count(*) filter (where ${ending} is null)::int`.as("still"),
    })
    .from(manifestItems)
    .where(eq(manifestItems.manifestId, courierManifests.id))
    .having(sql`count(*) > 0`)
    .as("counts");
  const rows = await tx
    .select({
      row: courierManifests,
      branchName: branchNameOf(courierManifests.branchId),
      ...{ count: counts.count, delivered: counts.delivered, returned: counts.returned },
      ...{ gone: counts.gone, left: counts.left },
    })
    .from(courierManifests)
    .innerJoinLateral(counts, sql`true`)
    .where(where)
    .orderBy(desc(courierManifests.id))
    .limit(limit);
  return rows.map(({ row, ...rest }) => ({
    ...rest,
    ...{ id: row.id, branchId: row.branchId, day: row.day },
    ...{ courierId: row.courierId, courierName: row.courierName },
    openedAt: row.openedAt.toISOString(),
    leftAt: row.leftAt?.toISOString() ?? null,
  }));
}

/** شحنة خرجت من هذا الفرع في كشفه، ولو صار نطاقها غيره بعدها. من يناديها فحص حقه في الكشف */
const itemsOf = (tx: Tx, manifestId: number, amount: SQL<number | null>) =>
  elevated(tx, () =>
    tx
      .select({
        number: shipments.number,
        merchantName: merchants.name,
        recipientName: shipments.recipientName,
        phone: shipments.recipientPhone,
        areaName: areas.name,
        address: shipments.address,
        pieces: shipments.pieces,
        codAmount: amount,
        ending: manifestItems.ending,
        endedAt: manifestItems.endedAt,
      })
      .from(manifestItems)
      .innerJoin(shipments, eq(shipments.id, manifestItems.shipmentId))
      .innerJoin(merchants, eq(merchants.id, shipments.merchantId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(eq(manifestItems.manifestId, manifestId))
      .orderBy(asc(areas.name), asc(shipments.id)),
  );

export const listManifests = (
  db: Db,
  actor: Actor,
  { cursor, ...filters }: ManifestFilters & { cursor?: number | undefined },
  size = PAGE,
) =>
  db.asActor(actor, async (tx) => {
    const where = and(
      inBranches(actor, courierManifests.branchId),
      ...matching(filters),
      cursor === undefined ? undefined : lt(courierManifests.id, cursor),
    );
    return pageOf(await read(tx, where, size + 1), ({ id }) => id, size);
  });

export const manifestFile = (db: Db, actor: Actor, id: number): Promise<ManifestFile> =>
  db.asActor(actor, async (tx) => {
    const where = and(eq(courierManifests.id, id), inBranches(actor, courierManifests.branchId));
    const [manifest] = await read(tx, where, 1);
    if (!manifest) throw notFound("الكشف");
    const items = await itemsOf(tx, id, visibleAmount(actor));
    return {
      ...manifest,
      items: items.map(({ phone, endedAt, ...item }) => ({
        ...item,
        phone: actor.seesPhones ? phone : maskPhone(phone),
        endedAt: endedAt?.toISOString() ?? null,
      })),
    };
  });

export const ownManifests = (
  db: Db,
  actor: Actor,
  { q, cursor }: { q?: string | undefined; cursor?: number | undefined },
) =>
  db.asActor(actor, async (tx) => {
    const where = and(
      eq(courierManifests.courierId, actor.id),
      ...matching({ q }),
      cursor === undefined ? undefined : lt(courierManifests.id, cursor),
    );
    return pageOf(await elevated(tx, () => read(tx, where, PAGE + 1)), ({ id }) => id);
  });

/** عنوان الزبون وهاتفه في قائمة يومه ما دامت معه، ولا يبقيان عنده بعدها */
export const ownManifestFile = (db: Db, actor: Actor, id: number): Promise<OwnManifestFile> =>
  db.asActor(actor, async (tx) => {
    const where = and(eq(courierManifests.id, id), eq(courierManifests.courierId, actor.id));
    const [manifest] = await elevated(tx, () => read(tx, where, 1));
    if (!manifest) throw notFound("الكشف");
    const items = await itemsOf(tx, id, sql`${shipments.codAmount}`.mapWith(Number));
    return {
      ...manifest,
      items: items.map(({ number, recipientName, areaName, codAmount, ending, endedAt }) => ({
        ...{ number, recipientName, areaName, codAmount: codAmount ?? 0, ending },
        endedAt: endedAt?.toISOString() ?? null,
      })),
    };
  });
