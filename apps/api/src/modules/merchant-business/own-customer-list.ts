/** زبائن التاجر: من طلبوا منه هو. تُقرأ من شحناته، ولا يُعرف منها أن غيره يعرفهم */
import { normalizeIraqiMobile, type OwnCustomer, type OwnCustomerList } from "@dahab/shared";
import { and, desc, eq, inArray, lt, ne, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { IS_DELIVERED, shipmentsOfMember } from "../../lib/scope.ts";
import { notRemoved } from "../customers/own-customers.service.ts";
import type { PhoneMarks } from "../customers/phone-marks.ts";
import { byPartOfCustomer, IS_RETURNED } from "../merchant-shipments/own-filters.ts";

interface Wanted {
  q?: string | undefined;
  cursor?: number | undefined;
}

export const ownCustomers = (
  db: Db,
  marks: PhoneMarks,
  member: Member,
  { q, cursor }: Wanted,
  size = PAGE,
): Promise<OwnCustomerList> =>
  db.asMember(member, async (tx) => {
    const wanted = q ? await matching(tx, member, q) : undefined;
    if (wanted === null) return { items: [], nextCursor: null };
    // كل زبون عند آخر طلب له، فلا يُقرأ كل ما أرسله التاجر من أول يوم
    const rows = await tx
      .select({
        id: shipments.id,
        phone: shipments.recipientPhone,
        name: shipments.recipientName,
        governorate: shipments.governorate,
        areaName: areas.name,
        createdAt: shipments.createdAt,
        number: shipments.number,
      })
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(
        and(
          shipmentsOfMember(member),
          ne(shipments.status, "cancelled"),
          IS_LAST_OF_CUSTOMER,
          cursor === undefined ? undefined : lt(shipments.id, cursor),
          wanted,
        ),
      )
      .orderBy(desc(shipments.id))
      .limit(size + 1);
    const { items, nextCursor } = pageOf(rows, ({ id }) => id, size);
    const kept = await notRemoved(tx, marks, member.merchantId, items);
    const figures = await figuresOf(
      tx,
      member,
      kept.map(({ phone }) => phone),
    );
    return {
      items: kept.map(({ id: _, createdAt, number, ...customer }) => ({
        ...customer,
        ...(figures.get(customer.phone) ?? { orders: 0, arrived: 0, returned: 0 }),
        lastAt: createdAt.toISOString(),
        lastNumber: number,
      })),
      nextCursor,
    };
  });

/** نطاق الأحدث منها تفرضه القاعدة، فهو مما يراه هذا الموظف وحده */
const IS_LAST_OF_CUSTOMER = sql`not exists (select 1 from shipments newer
  where newer.merchant_id = ${shipments.merchantId}
    and newer.recipient_phone = ${shipments.recipientPhone}
    and newer.id > ${shipments.id} and newer.status <> 'cancelled')`;

function matching(tx: Tx, member: Member, q: string): Promise<SQL | undefined | null> {
  const phone = normalizeIraqiMobile(q);
  return phone
    ? Promise.resolve(eq(shipments.recipientPhone, phone))
    : byPartOfCustomer(tx, member, q);
}

type Figures = Pick<OwnCustomer, "orders" | "arrived" | "returned">;
async function figuresOf(
  tx: Tx,
  member: Member,
  phones: readonly string[],
): Promise<Map<string, Figures>> {
  const count = (where: SQL) => sql<number>`(count(*) filter (where ${where}))::int`;
  const rows = await tx
    .select({
      phone: shipments.recipientPhone,
      orders: count(sql`${shipments.splitFromId} is null`),
      arrived: count(IS_DELIVERED),
      returned: count(IS_RETURNED),
    })
    .from(shipments)
    .where(
      and(
        shipmentsOfMember(member),
        ne(shipments.status, "cancelled"),
        inArray(shipments.recipientPhone, [...phones]),
      ),
    )
    .groupBy(shipments.recipientPhone);
  return new Map(rows.map(({ phone, ...figures }) => [phone, figures]));
}
