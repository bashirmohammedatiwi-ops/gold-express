/** قائمة شحنات المفتاح الحقيقي وأعدادها. تاجر كبير له مئات الآلاف، فلكل طريق فهرسه */
import {
  type ApiCounts,
  type ApiCountsQuery,
  type ApiShipmentList,
  type ApiShipmentsQuery,
  countedDays,
  STATUSES,
  type Status,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { pageOf } from "../../lib/page.ts";
import { IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import { IS_COMING_BACK } from "../merchant-shipments/own-shipment-view.ts";
import { numbersOfDays, onDays } from "../shipments/shipment-filters.ts";
import { assertOwnStore } from "./api-place.ts";
import { findApiShipments, type Links } from "./api-shipment-view.ts";

/** شرط «أو» بين رقمي الزبون أو بين الحالات يقرأ كل شحنات التاجر، فيُقرأ كل طريق وحده من فهرسه */
function pathsOf({ phone, status = [] }: ApiShipmentsQuery): (SQL | undefined)[] {
  if (phone) {
    const isIn = status.length > 0 ? inArray(shipments.status, status) : undefined;
    const { recipientPhone, recipientPhone2 } = shipments;
    return [and(eq(recipientPhone, phone), isIn), and(eq(recipientPhone2, phone), isIn)];
  }
  return status.length > 0 ? status.map((one) => eq(shipments.status, one)) : [undefined];
}

export async function listShipments(
  tx: Tx,
  member: Member,
  query: ApiShipmentsQuery,
  links: Links,
): Promise<ApiShipmentList> {
  const { reference, store_id, created_from, created_to, cursor, limit } = query;
  if (store_id !== undefined) await assertOwnStore(tx, member, store_id);
  const wanted = and(
    shipmentsOfMember(member),
    reference === undefined ? undefined : eq(shipments.reference, reference),
    store_id === undefined ? undefined : eq(shipments.storeId, store_id),
    ...onDays(shipments.createdAt, created_from, created_to),
    ...(await numbersOfDays(tx, { createdFrom: created_from, createdTo: created_to })),
    cursor === undefined ? undefined : lt(shipments.id, cursor),
  );
  // تُختار الصفحة أولاً، ثم تُقرأ تفاصيل شحناتها وحدها
  const chosen = pathsOf(query).map(
    (path) =>
      sql`(${tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(and(wanted, path))
        .orderBy(desc(shipments.id))
        .limit(limit + 1)})`,
  );
  const isChosen = sql`${shipments.id} in (${sql.join(chosen, sql` union all `)})`;
  const found = await findApiShipments(tx, member, isChosen, links, [], limit + 1);
  const { items, nextCursor } = pageOf(found, ({ row }) => row.id, limit);
  return { items: items.map(({ shipment }) => shipment), next: nextCursor };
}

export async function countShipments(
  tx: Tx,
  member: Member,
  query: ApiCountsQuery,
): Promise<ApiCounts> {
  const { store_id } = query;
  if (store_id !== undefined) await assertOwnStore(tx, member, store_id);
  const days = countedDays(query);
  const rows = await tx
    .select({
      status: shipments.status,
      count: sql<number>`count(*)::int`,
      returning: sql<number>`(count(*) filter (where ${IS_OPEN} and ${IS_COMING_BACK}))::int`,
    })
    .from(shipments)
    .where(
      and(
        shipmentsOfMember(member),
        store_id === undefined ? undefined : eq(shipments.storeId, store_id),
        ...onDays(shipments.createdAt, days.from, days.to),
      ),
    )
    .groupBy(shipments.status);
  return toCounts(days, rows);
}

interface Counted {
  status: Status;
  count: number;
  returning: number;
}
export function toCounts(
  { from, to }: ReturnType<typeof countedDays>,
  rows: readonly Counted[],
): ApiCounts {
  const sum = (list: readonly Counted[], of: "count" | "returning") =>
    list.reduce((total, row) => total + row[of], 0);
  return {
    ...{ created_from: from, created_to: to },
    ...{ total: sum(rows, "count"), returning: sum(rows, "returning") },
    statuses: Object.fromEntries(
      STATUSES.map((status) => [
        status,
        sum(
          rows.filter((row) => row.status === status),
          "count",
        ),
      ]),
    ) as ApiCounts["statuses"],
  };
}
