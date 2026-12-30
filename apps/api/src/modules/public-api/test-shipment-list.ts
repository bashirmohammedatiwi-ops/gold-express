/** قائمة الشحنات التجريبية وأعدادها، بمرشحات الحقيقية نفسها */
import {
  type ApiCounts,
  type ApiCountsQuery,
  type ApiShipmentsQuery,
  countedDays,
  FINAL_STATUSES,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { testShipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { pageOf } from "../../lib/page.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { toCounts } from "./api-shipment-list.ts";
import { assertTestStore } from "./test-stores.ts";

const said = (field: "phone" | "phone2" | "status") =>
  sql`${testShipments.shipment} ->> ${sql.raw(`'${field}'`)}`;

export async function listTests(tx: Tx, member: Member, query: ApiShipmentsQuery) {
  const { reference, phone, status, cursor, limit } = query;
  const rows = await tx
    .select()
    .from(testShipments)
    .where(
      and(
        mine(member),
        await inQuery(tx, member, { ...query, from: query.created_from, to: query.created_to }),
        reference === undefined ? undefined : eq(testShipments.reference, reference),
        phone === undefined ? undefined : or(eq(said("phone"), phone), eq(said("phone2"), phone)),
        status && inArray(said("status"), status),
        cursor === undefined ? undefined : lt(testShipments.id, cursor),
      ),
    )
    .orderBy(desc(testShipments.id))
    .limit(limit + 1);
  return pageOf(rows, ({ id }) => id, limit);
}

export async function countTests(
  tx: Tx,
  member: Member,
  query: ApiCountsQuery,
): Promise<ApiCounts> {
  const days = countedDays(query);
  const rows = await tx
    .select({ shipment: testShipments.shipment })
    .from(testShipments)
    .where(and(mine(member), await inQuery(tx, member, { ...query, ...days })));
  const statusOf = ({ shipment: { status, is_returning } }: (typeof rows)[number]) => ({
    ...{ status, count: 1 },
    returning: Number(is_returning && !FINAL_STATUSES.includes(status)),
  });
  return toCounts(days, rows.map(statusOf));
}

/** المتجر والأيام، للقائمة وللعدد */
async function inQuery(
  tx: Tx,
  member: Member,
  { store_id, from, to }: { store_id?: number; from?: string; to?: string },
): Promise<SQL | undefined> {
  if (store_id !== undefined) await assertTestStore(tx, member, store_id);
  return and(
    store_id === undefined ? undefined : eq(testShipments.storeId, store_id),
    ...onDays(testShipments.createdAt, from, to),
  );
}

export const mine = ({ merchantId, allStores, storeIds }: Member): SQL | undefined =>
  and(
    eq(testShipments.merchantId, merchantId),
    allStores ? undefined : inArray(testShipments.storeId, [...storeIds]),
  );
