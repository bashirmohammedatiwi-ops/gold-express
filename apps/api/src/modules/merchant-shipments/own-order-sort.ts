import { GOVERNORATES, type OwnOrderSort, type ownShipmentListQuery } from "@dahab/shared";
import { and, asc, desc, eq, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";

// الاسم الذي يقرؤه التاجر، لا الرمز الإنكليزي المحفوظ.
const province = sql`case ${shipments.governorate} ${sql.join(
  Object.entries(GOVERNORATES).map(([code, name]) => sql`when ${code} then ${name}::text`),
  sql` `,
)} end`;

/** الخانات الفارغة أخيراً في الاتجاهين، ولا يدخل null في مقارنة الحد بين الصفحات. */
function keysOf(sort: OwnOrderSort, ascending: boolean): SQL[] {
  const missing = (value: SQL) => (ascending ? sql`${value} is null` : sql`${value} is not null`);
  switch (sort) {
    case "area":
      return [missing(sql`${areas.name}`), sql`coalesce(${areas.name}, '')`];
    case "governorate":
      return [province];
    case "codAmount":
      return [sql`${shipments.codAmount}`];
    case "createdAt":
      return [sql`${shipments.createdAt}`];
    case "reference": {
      // "10" بعد "2". الوصل الذي فيه حروف يُرتب بنصه كما كتبه التاجر.
      const ref = sql`${shipments.reference}`;
      const digits = sql`translate(${ref}, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')`;
      return [
        missing(ref),
        sql`case when ${digits} ~ '^[0-9]+$' then ${digits}::numeric else -1 end`,
        sql`coalesce(${ref}, '')`,
      ];
    }
  }
}

type ListOrder = Pick<z.output<typeof ownShipmentListQuery>, "sort" | "order" | "cursor">;

/** المعرّف يحسم القيم المتساوية، ويبقى هو وحده في الرابط. نقرأ مفتاحه داخل الاستعلام نفسه
 * حتى لا تضيع أجزاء الثانية من تاريخ الإضافة ولا نعرض قيمة تخص حساباً آخر. */
export function orderWindow(member: Member, { sort, order, cursor }: ListOrder) {
  if (!sort) {
    return { orderBy: [desc(shipments.id)], after: cursor ? lt(shipments.id, cursor) : undefined };
  }
  const ascending = order !== "desc";
  const keys = [...keysOf(sort, ascending), sql`${shipments.id}`];
  const orderBy = keys.map((key) => (ascending ? asc(key) : desc(key)));
  if (!cursor) return { orderBy, after: undefined };
  const tuple = sql.join(keys, sql`, `);
  const join =
    sort === "area" ? sql`left join ${areas} on ${areas.id} = ${shipments.areaId}` : sql``;
  const pivot = and(shipmentsOfMember(member), eq(shipments.id, cursor));
  const after = sql`(${tuple}) ${ascending ? sql`>` : sql`<`} (
    select ${tuple} from ${shipments} ${join} where ${pivot}
  )`;
  return { orderBy, after };
}
