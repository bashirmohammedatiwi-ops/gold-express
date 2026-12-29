/** قراءة التاجر لشحناته: الأقسام والبحث والأعداد */
import {
  isShipmentNumber,
  normalizeCode,
  normalizeIraqiMobile,
  type OwnShipment,
  type OwnShipmentCounts,
  type OwnShipmentList,
  type OwnView,
  type ownShipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { and, desc, eq, gt, ilike, inArray, like, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { escapeLike, IS_OPEN, inStoresOf, shipmentsOfMember } from "../../lib/scope.ts";
import {
  IS_COMING_BACK,
  needOf,
  summaryFor,
  toOwnSummary,
  viewOwnShipment,
} from "./own-shipment-view.ts";

/** الاسم وجزء الرقم بلا فهرس، فيُبحث بهما في شحنات التاجر الأخيرة وحدها */
const IS_OLD = sql`${shipments.createdAt} < now() - interval '90 days'`;
/** يُقرأ قبل البحث، فبرقم معروف تختار القاعدة فهرسها */
async function lastOldId(tx: Tx, member: Member): Promise<number> {
  const [old] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(and(eq(shipments.merchantId, member.merchantId), IS_OLD))
    .orderBy(desc(shipments.createdAt))
    .limit(1);
  return old?.id ?? 0;
}
const LEAST_DIGITS = 4;
/** ومن يرسل كثيراً لا نقرأ له أكثر منها. تكفي أكبر تاجر شهراً، وتُقرأ في أقل من عُشر ثانية */
const LATEST_SEARCHED = 50_000;

const inView = (member: Member): Record<OwnView, SQL | undefined> => ({
  needs: and(IS_OPEN, sql`${needOf(member)} is not null`),
  running: and(IS_OPEN, sql`not ${IS_COMING_BACK}`),
  returning: and(IS_OPEN, IS_COMING_BACK),
  delivered: inArray(shipments.status, ["delivered", "partially_delivered"]),
  ended: inArray(shipments.status, ["returned", "lost", "cancelled"]),
});

/** طرق البحث، ولكل واحد فهرسه. تُقرأ منفصلة، فشرط «أو» بينها يقرأ كل شحنات التاجر */
async function pathsTo(tx: Tx, member: Member, q: string): Promise<(SQL | undefined)[]> {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const byOldNumber = eq(shipments.oldNumber, normalizeCode(q));
  if (isShipmentNumber(compact)) return [eq(shipments.number, compact), byOldNumber];
  const phone = normalizeIraqiMobile(q);
  if (phone) return [eq(shipments.recipientPhone, phone), eq(shipments.recipientPhone2, phone)];
  const byReference = eq(shipments.reference, text);
  const isName = !/^\d+$/.test(compact);
  if (!isName && compact.length < LEAST_DIGITS) return [byReference, byOldNumber];
  // تُؤخذ شحناته أولاً ثم يُقرأ النص فيها. ورقم التاجر في select: لو عرفته القاعدة كبيراً لمرت
  // بالأرقام على شحنات غيره كلها، ومن لم يرسل منذ مدة بينه وبين آخرها مليون
  const latest = tx
    .select({
      id: shipments.id,
      name: shipments.recipientName,
      phone: shipments.recipientPhone,
    })
    .from(shipments)
    .where(
      and(
        sql`${shipments.merchantId} = (select ${member.merchantId}::integer)`,
        inStoresOf(member),
        gt(shipments.id, await lastOldId(tx, member)),
      ),
    )
    .orderBy(desc(shipments.id))
    .limit(LATEST_SEARCHED)
    .as("latest");
  const bySome = tx
    .select({ id: latest.id })
    .from(latest)
    .where(
      isName ? ilike(latest.name, `%${escapeLike(text)}%`) : like(latest.phone, `%${compact}%`),
    );
  return [byReference, byOldNumber, inArray(shipments.id, bySome)];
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
    {
      view,
      q,
      code,
      cursor,
    }: Omit<z.output<typeof ownShipmentListQuery>, "cursor"> & {
      cursor?: number | undefined;
    },
    size = PAGE,
  ): Promise<OwnShipmentList> {
    return this.#db.asMember(member, async (tx) => {
      const after = cursor ? lt(shipments.id, cursor) : undefined;
      const paths = code
        ? pathsToCode(code)
        : q
          ? await pathsTo(tx, member, q)
          : [inView(member)[view]];
      // تُختار الصفحة أولاً، ثم تُقرأ تفاصيل شحناتها وحدها
      const found = paths.map(
        (path) =>
          sql`(${tx
            .select({ id: shipments.id })
            .from(shipments)
            .where(and(shipmentsOfMember(member), path, after))
            .orderBy(desc(shipments.id))
            .limit(size + 1)})`,
      );
      const rows = await tx
        .select(summaryFor(member))
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(sql`${shipments.id} in (${sql.join(found, sql` union all `)})`)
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
    return this.#db.asMember(member, (tx) =>
      viewOwnShipment(tx, member, number, this.#trackingBase),
    );
  }
}
