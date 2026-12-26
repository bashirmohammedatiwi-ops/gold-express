/** قراءة التاجر لشحناته: الأقسام والبحث والأعداد */
import {
  isShipmentNumber,
  normalizeIraqiMobile,
  type OwnShipment,
  type OwnShipmentCounts,
  type OwnShipmentList,
  type OwnView,
  type ownShipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { escapeLike, IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import {
  IS_COMING_BACK,
  needOf,
  summaryFor,
  toOwnSummary,
  viewOwnShipment,
} from "./own-shipment-view.ts";

/** الاسم وجزء الرقم بلا فهرس، فيُبحث بهما في شحنات التاجر الأخيرة وحدها */
const RECENT = sql`${shipments.createdAt} > now() - interval '90 days'`;
const LEAST_DIGITS = 4;

const inView = (member: Member): Record<OwnView, SQL | undefined> => ({
  needs: and(IS_OPEN, sql`${needOf(member)} is not null`),
  running: and(IS_OPEN, sql`not ${IS_COMING_BACK}`),
  returning: and(IS_OPEN, IS_COMING_BACK),
  delivered: inArray(shipments.status, ["delivered", "partially_delivered"]),
  ended: inArray(shipments.status, ["returned", "lost", "cancelled"]),
});

function matching(q: string): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  if (isShipmentNumber(compact)) return eq(shipments.number, compact);
  const phone = normalizeIraqiMobile(q);
  if (phone)
    return sql`(${shipments.recipientPhone} = ${phone} or ${shipments.recipientPhone2} = ${phone})`;
  const paths = [eq(shipments.reference, text)];
  if (!/^\d+$/.test(compact)) {
    paths.push(sql`(${shipments.recipientName} ilike ${`%${escapeLike(text)}%`} and ${RECENT})`);
  } else if (compact.length >= LEAST_DIGITS) {
    paths.push(sql`(${shipments.recipientPhone} like ${`%${compact}%`} and ${RECENT})`);
  }
  return sql`(${sql.join(paths, sql` or `)})`;
}

export class OwnShipmentsReader {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    member: Member,
    {
      view,
      q,
      cursor,
    }: Omit<z.output<typeof ownShipmentListQuery>, "cursor"> & {
      cursor?: number | undefined;
    },
    size = PAGE,
  ): Promise<OwnShipmentList> {
    return this.#db.asMember(member, async (tx) => {
      const rows = await tx
        .select(summaryFor(member))
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(
          and(
            shipmentsOfMember(member),
            q ? matching(q) : inView(member)[view],
            cursor ? lt(shipments.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(shipments.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      return { ...page, items: page.items.map(toOwnSummary) };
    });
  }

  /** أرقام رئيسيته. المسلّم اليوم يُبحث عنه في شحنات آخر 45 يوماً، ولا تبقى مفتوحة بعدها */
  counts(member: Member): Promise<OwnShipmentCounts> {
    return this.#db.asMember(member, async (tx) => {
      const views = inView(member);
      const count = (where: SQL | undefined) =>
        sql<number>`(count(*) filter (where ${where}))::int`;
      const open = onlyRow(
        await tx
          .select({
            needs: count(views.needs),
            running: count(views.running),
            returning: count(views.returning),
          })
          .from(shipments)
          .where(and(shipmentsOfMember(member), IS_OPEN)),
      );
      const deliveredToday = await tx.$count(
        shipments,
        and(
          shipmentsOfMember(member),
          views.delivered,
          sql`${shipments.createdAt} > now() - interval '45 days'`,
          sql`${shipments.statusChangedAt} >=
            date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad'`,
        ),
      );
      return { ...open, deliveredToday };
    });
  }

  get(member: Member, number: string): Promise<OwnShipment> {
    return this.#db.asMember(member, (tx) => viewOwnShipment(tx, member, number));
  }
}
