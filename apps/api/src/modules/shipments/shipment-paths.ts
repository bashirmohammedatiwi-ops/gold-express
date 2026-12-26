/** الطرق إلى الشحنات: كل طريق له فهرسه، ونجمعها بـ union، لأن or يدفع القاعدة إلى المرور على ملايين الشحنات */
import {
  isShipmentNumber,
  normalizeCode,
  normalizeIraqiMobile,
  type shipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { eq, inArray, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion, escapeLike, IS_LATE, IS_OPEN } from "../../lib/scope.ts";

type Filters = Omit<z.output<typeof shipmentListQuery>, "q" | "cursor">;

/** مع فلتر آخر قد تسقط أحدث الشحنات، فنأخذ من كل طريق أكثر مما يُعرض */
export const FILTERED_DEPTH = 500;

/** كم نأخذ من كل طريق بحث، وقبل أي شحنة */
interface Slice {
  depth: number;
  before: number | undefined;
}
const latestFirst = ({ depth, before }: Slice, id: SQL) => ({
  where: before === undefined ? sql`true` : sql`${id} < ${before}`,
  end: sql`order by ${id} desc limit ${depth}`,
});

/** كل ما قد يعنيه النص المكتوب في خانة البحث */
export function matching(actor: Actor, q: string, slice: Slice): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const phone = normalizeIraqiMobile(q);
  const paths = [
    sql`select id from shipments where reference = ${text}`,
    sql`select id from shipments where old_number = ${normalizeCode(q)}`,
  ];
  if (isShipmentNumber(compact)) {
    paths.push(sql`select id from shipments where number = ${compact}`);
  }
  if (phone) {
    const { where, end } = latestFirst(slice, sql`id`);
    for (const column of [sql`recipient_phone`, sql`recipient_phone2`]) {
      paths.push(sql`(select id from shipments where ${column} = ${phone} and ${where} ${end})`);
    }
  }
  if (!/^\d+$/.test(compact) && text.length >= 2) {
    paths.push(...ofMerchantNamed(actor, `%${escapeLike(text)}%`, slice));
  }
  return sql`(${sql.join(paths, sql` union `)})`;
}

/**
 * آخر شحنات كل تاجر يطابق اسمه. لمن نطاقه أضيق من الشركة نبدأ من فروعه،
 * وإلا مررنا على كل شحنات التاجر في الفروع الأخرى بحثاً عن القليل الذي يراه.
 */
function ofMerchantNamed(actor: Actor, name: string, slice: Slice): SQL[] {
  const { where: inSlice, end } = latestFirst(slice, sql`s.id`);
  const latest = (merchantIds: SQL, where: SQL) => sql`select recent.id
    from (${merchantIds}) as m(id)
    cross join lateral (select s.id from shipments s
      where s.merchant_id = m.id and ${where} and ${inSlice} ${end}) recent`;
  const named = sql`select * from merchant_ids_named(${name})`;
  if (actor.scope === "company") return [latest(named, sql`true`)];
  const mine = sql`select id from merchants where name ilike ${name} order by id desc limit 100`;
  const branchIds = sql`any ((select app_branch_ids())::integer[])`;
  return [
    latest(mine, sql`s.origin_branch_id = ${branchIds}`),
    latest(named, sql`s.destination_branch_id = ${branchIds}`),
    sql`select id from shipments where current_branch_id = ${branchIds} and ${IS_OPEN}
      and merchant_id in (${named})`,
  ];
}

/** عمود فرع في الشحنة، والفروع المطلوبة فيه */
interface Place {
  column: PgColumn;
  branches: SQL;
}
const { originBranchId, destinationBranchId, currentBranchId, nextBranchId } = shipments;
const at = (branches: SQL, ...columns: PgColumn[]): Place[] =>
  columns.map((column) => ({ column, branches }));
const one = (branchId: number) => sql`select ${branchId}::integer`;

/** أضيق مكان يحدده الطلب أو نطاق صاحبه. فارغ: كل الشركة */
export function placesOf(actor: Actor, { atBranchId, branchId, regionId }: Filters): Place[] {
  if (atBranchId) return at(one(atBranchId), currentBranchId);
  if (branchId) return at(one(branchId), originBranchId, destinationBranchId);
  if (regionId) return at(sql`${branchIdsOfRegion(regionId)}`, currentBranchId);
  const everyWay = [originBranchId, destinationBranchId, currentBranchId, nextBranchId];
  if (actor.scope === "region" && actor.regionId !== null) {
    return at(sql`${branchIdsOfRegion(actor.regionId)}`, ...everyWay);
  }
  if (actor.scope === "branch" && actor.branchId !== null) {
    return at(one(actor.branchId), ...everyWay);
  }
  return [];
}

/**
 * آخر شحنات كل فرع، من فهرس كل عمود وحده. فرع جديد له عشر شحنات
 * لا نجدها بالمرور على آخر ما في الشركة.
 */
export function latestAt(places: Place[], where: SQL | undefined, slice: Slice): SQL | undefined {
  if (places.length === 0) return undefined;
  const { end } = latestFirst(slice, sql`${shipments.id}`);
  const paths = places.map(
    ({ column, branches }) => sql`(select recent.id from (${branches}) as place(id)
      cross join lateral (select ${shipments.id} from ${shipments}
        where ${column} = place.id and ${where} ${end}) recent)`,
  );
  return sql`(${sql.join(paths, sql` union `)})`;
}

/**
 * المرور من فروعه يسبق غيره حين لا يضيّق الفلتر شيئاً: لا فلتر سوى المكان، أو «سُلّمت» وهي أكثر الشحنات.
 * ما سواهما نادر في الفرع وله فهرسه، فالمرور من كل فرع يقرأ شحناته كلها بحثاً عن القليل.
 */
export function isBroad({ atBranchId, branchId, regionId, status, ...narrow }: Filters): boolean {
  if (status !== undefined && status !== "delivered") return false;
  return Object.values(narrow).every((value) => value === undefined);
}

/** ما اختاره في الفلاتر */
export const wanted = (query: Filters): (SQL | undefined)[] => {
  const { status, direction, merchantId, branchId, atBranchId, regionId } = query;
  const { stationId, courierId } = query;
  return [
    status && eq(shipments.status, status),
    direction && eq(shipments.direction, direction),
    merchantId ? eq(shipments.merchantId, merchantId) : undefined,
    query.needsArea ? isNull(shipments.areaId) : undefined,
    query.offHours ? isNotNull(shipments.offHoursAt) : undefined,
    branchId ? or(eq(originBranchId, branchId), eq(destinationBranchId, branchId)) : undefined,
    atBranchId ? eq(currentBranchId, atBranchId) : undefined,
    regionId ? inArray(currentBranchId, branchIdsOfRegion(regionId)) : undefined,
    stationId ? eq(shipments.stationId, stationId) : undefined,
    courierId ? eq(shipments.holderUserId, courierId) : undefined,
    query.late ? IS_LATE : undefined,
  ];
};
