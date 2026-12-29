/** أماكن الاستلام: من يستلم من كل مكان عادة، وما لا مندوب له، وما لا يرسل شحنات */
import {
  type MerchantPlaceRow,
  type merchantPlacesQuery,
  normalizeIraqiMobile,
  type PlaceLack,
  SILENT_PLACE_DAYS,
  type usualCourierBody,
} from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { carriers, merchants, shipments, stores, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { holdersOf } from "../../lib/roles.ts";
import { branchIdsOfRegion, escapeLike } from "../../lib/scope.ts";
import { courierAt } from "../shipments/operations.service.ts";

type Query = Omit<z.output<typeof merchantPlacesQuery>, "cursor"> & { cursor?: string | undefined };

/** المتجر، أو التاجر الذي لا متاجر له */
const BRANCH = sql`coalesce(${stores.branchId}, ${merchants.branchId})`;
const COURIER = sql`case when ${stores.id} is null then ${merchants.pickupCourierId}
  else ${stores.pickupCourierId} end`;
/** سطر واحد من فهرس المتجر أو التاجر */
const LAST = sql`case when ${stores.id} is null
  then (select s.created_at from ${shipments} s where s.merchant_id = ${merchants.id}
    order by s.id desc limit 1)
  else (select s.created_at from ${shipments} s where s.store_id = ${stores.id}
    order by s.id desc limit 1) end`;

const LACKS: Record<PlaceLack, SQL> = {
  courier: sql`${COURIER} is null`,
  shipments: sql`coalesce(${LAST}, ${stores.createdAt}, ${merchants.createdAt})
    < now() - make_interval(days => ${SILENT_PLACE_DAYS})`,
};

export class PlacesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** بصلاحية النظام بعد حصر النطاق: من يرى التاجر يعرف متى أرسل آخر مرة، ولو لم يرَ شحناته */
  list(actor: Actor, { q, branchId, lacks, cursor }: Query, size = PAGE) {
    const [merchantId, storeId] = (cursor ?? "").split("-").map(Number);
    const phone = q && normalizeIraqiMobile(q);
    const name = q && `%${escapeLike(q)}%`;
    const where = and(
      sql`${merchants.isActive}`,
      sql`not exists (select 1 from ${carriers} where ${carriers.merchantId} = ${merchants.id})`,
      placeInScope(actor),
      branchId ? sql`${BRANCH} = ${branchId}` : undefined,
      q
        ? sql`(${merchants.name} ilike ${name} or ${stores.name} ilike ${name}
            or ${merchants.phone} = ${phone})`
        : undefined,
      lacks && LACKS[lacks],
      cursor
        ? sql`(${merchants.id}, coalesce(${stores.id}, 0)) < (${merchantId}, ${storeId})`
        : undefined,
    );
    return this.#db.asActor(actor, (tx) =>
      elevated(tx, async () => {
        const { rows } = await tx.execute<MerchantPlaceRow & Record<string, unknown>>(sql`
          select ${merchants.id} as "merchantId", ${merchants.name} as "merchantName",
            ${merchants.phone} as phone, ${stores.id} as "storeId", ${stores.name} as "storeName",
            ${BRANCH} as "branchId",
            (select d.name from branch_directory d where d.id = ${BRANCH}) as "branchName",
            ${COURIER} as "courierId",
            (select u.full_name from ${users} u where u.id = ${COURIER}) as "courierName",
            ${LAST} as "lastShipmentAt"
          from ${merchants}
          left join ${stores} on ${stores.merchantId} = ${merchants.id} and ${stores.isActive}
          where ${where}
          order by ${merchants.id} desc, coalesce(${stores.id}, 0) desc
          limit ${size + 1}`);
        const items = rows.map(({ lastShipmentAt, ...row }) => ({
          ...row,
          lastShipmentAt: lastShipmentAt && new Date(lastShipmentAt).toISOString(),
        }));
        return pageOf(items, (row) => `${row.merchantId}-${row.storeId ?? 0}`, size);
      }),
    );
  }

  /** طلب الاستلام الجديد يُسند إليه وحده. وما أُسند قبله يبقى لصاحبه */
  setCourier(
    actor: Actor,
    merchantId: number,
    { storeId, courierId }: z.output<typeof usualCourierBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const place = await placeHere(tx, actor, merchantId, storeId);
      const courier = courierId && (await courierAt(tx, courierId, place.branchId));
      const values = { pickupCourierId: courierId };
      // المشرف يختار مندوبيه ولا يعدّل بيانات التاجر، والمكان من فرعه كما فُحص
      await elevated(tx, () =>
        storeId === null
          ? tx.update(merchants).set(values).where(eq(merchants.id, merchantId))
          : tx.update(stores).set(values).where(eq(stores.id, storeId)),
      );
      await writeAudit(tx, meta, {
        ...{ actor, action: "merchant.pickup_courier", branchId: place.branchId },
        entity: { id: merchantId, label: place.name },
        before: { courier: place.courierName },
        after: { courier: courier ? courier.fullName : null },
      });
    });
  }
}

/** فرع المكان نفسه: متجر البصرة لتاجر النجف يختار مندوبه فرع البصرة */
function placeInScope({ scope, regionId, branchId }: Actor): SQL | undefined {
  if (scope === "company") return undefined;
  if (scope === "region") return sql`${BRANCH} in ${branchIdsOfRegion(regionId ?? 0)}`;
  return sql`${BRANCH} = ${branchId}`;
}

async function placeHere(tx: Tx, actor: Actor, merchantId: number, storeId: number | null) {
  const [place] = await tx
    .select({
      name: sql<string>`coalesce(${stores.name}, ${merchants.name})`,
      branchId: BRANCH.mapWith(Number),
      courierName: sql<string | null>`(select u.full_name from ${users} u where u.id = ${COURIER})`,
    })
    .from(merchants)
    .leftJoin(stores, and(eq(stores.merchantId, merchants.id), eq(stores.id, storeId ?? 0)))
    .where(
      and(
        eq(merchants.id, merchantId),
        storeId === null ? undefined : eq(stores.id, storeId),
        placeInScope(actor),
      ),
    );
  if (!place) throw notFound("مكان الاستلام");
  return place;
}

/** مندوب المكان ما دام يعمل في فرعه. ومن نُقل أو توقف لا يُسند إليه، ويسنده الفرع بيده */
export async function usualCourier(
  tx: Tx,
  {
    merchantId,
    storeId,
    branchId,
  }: { merchantId: number; storeId: number | null; branchId: number },
): Promise<{ id: string; fullName: string } | undefined> {
  const [courier] = await elevated(tx, () =>
    tx
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(
        and(
          storeId === null
            ? sql`${users.id} = (select m.pickup_courier_id from ${merchants} m
                where m.id = ${merchantId})`
            : sql`${users.id} = (select s.pickup_courier_id from ${stores} s
                where s.id = ${storeId})`,
          eq(users.branchId, branchId),
          users.isActive,
          holdersOf("shipments.carry"),
        ),
      ),
  );
  return courier;
}
