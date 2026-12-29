/** قراءة التاجر لشحناته: الأقسام والبحث والأعداد */
import {
  isShipmentNumber,
  normalizeCode,
  normalizeIraqiMobile,
  type OwnShipment,
  type OwnShipmentCounts,
  type OwnShipmentList,
  type ownShipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import { byPartOfCustomer, IN_PLACE, inView, MARKED, narrowed, sectionOf } from "./own-filters.ts";
import { orderWindow } from "./own-order-sort.ts";
import { summaryFor, toOwnSummary, viewOwnShipment } from "./own-shipment-view.ts";

/** طرق البحث، ولكل واحد فهرسه. تُقرأ منفصلة، فشرط «أو» بينها يقرأ كل شحنات التاجر */
async function pathsTo(tx: Tx, member: Member, q: string): Promise<(SQL | undefined)[]> {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const byOldNumber = eq(shipments.oldNumber, normalizeCode(q));
  if (isShipmentNumber(compact)) return [eq(shipments.number, compact), byOldNumber];
  const phone = normalizeIraqiMobile(q);
  if (phone) return [eq(shipments.recipientPhone, phone), eq(shipments.recipientPhone2, phone)];
  const known = [eq(shipments.reference, text), byOldNumber];
  const byPart = await byPartOfCustomer(tx, member, q);
  return byPart ? [...known, byPart] : known;
}

/** ما قرأته الكاميرا: هذا الرقم وحده، على ملصقنا أو الملصق القديم أو وصله */
const pathsToCode = (code: string): SQL[] => {
  const read = normalizeCode(code);
  return [
    eq(shipments.number, read),
    eq(shipments.oldNumber, read),
    // الوصل يبقى كما كتبه
    inArray(shipments.reference, [code, read]),
  ];
};

export class OwnShipmentsReader {
  readonly #db: Db;
  readonly #trackingBase: string;

  constructor(db: Db, trackingBase: string) {
    this.#db = db;
    this.#trackingBase = trackingBase;
  }

  list(
    member: Member,
    query: Omit<z.output<typeof ownShipmentListQuery>, "cursor"> & {
      cursor?: number | undefined;
    },
    size = PAGE,
  ): Promise<OwnShipmentList> {
    return this.#db.asMember(member, async (tx) => {
      const { q, code } = query;
      const { after, orderBy } = orderWindow(member, query);
      const wanted = and(await narrowed(tx, query), after);
      const paths = code
        ? pathsToCode(code)
        : q
          ? await pathsTo(tx, member, q)
          : [sectionOf(member, query)];
      // تُختار الصفحة أولاً، ثم تُقرأ تفاصيل شحناتها وحدها
      const found = paths.map((path) => {
        const ids = tx.select({ id: shipments.id }).from(shipments);
        const source =
          query.sort === "area" ? ids.leftJoin(areas, eq(areas.id, shipments.areaId)) : ids;
        return sql`(${source
          .where(and(shipmentsOfMember(member), path, wanted))
          .orderBy(...orderBy)
          .limit(size + 1)})`;
      });
      const rows = await tx
        .select(summaryFor(member))
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(sql`${shipments.id} in (${sql.join(found, sql` union all `)})`)
        .orderBy(...orderBy)
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      return { ...page, items: page.items.map((found) => toOwnSummary(member, found)) };
    });
  }

  /** أرقام رئيسيته. كل واحد منها يفتح في القائمة ما يعدّه */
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
            yours: count(IN_PLACE.yours),
            company: count(IN_PLACE.company),
            courier: count(IN_PLACE.courier),
            heldBack: count(MARKED.held_back),
            unprinted: count(MARKED.unprinted),
          })
          .from(shipments)
          .where(and(shipmentsOfMember(member), IS_OPEN)),
      );
      const deliveredToday = await tx.$count(
        shipments,
        and(shipmentsOfMember(member), IN_PLACE.arrived, MARKED.today),
      );
      return { ...open, deliveredToday };
    });
  }

  get(member: Member, number: string): Promise<OwnShipment> {
    return this.#db.asMember(member, (tx) =>
      viewOwnShipment(tx, member, number, this.#trackingBase),
    );
  }
}
