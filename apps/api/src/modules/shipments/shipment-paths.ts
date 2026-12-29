/** الطرق إلى الشحنات: كل طريق له فهرسه، ونجمعها بـ union، لأن or يدفع القاعدة إلى المرور على ملايين الشحنات */
import {
  addDays,
  isShipmentNumber,
  normalizeCode,
  normalizeIraqiMobile,
  type ShipmentFilters,
  toLatinDigits,
} from "@dahab/shared";
import { type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion, escapeLike, IS_OPEN } from "../../lib/scope.ts";

export type Filters = Omit<ShipmentFilters, "q">;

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

/** الشحنة برقمها عندنا، أو في النظام القديم، أو رقم وصل تاجرها */
function numbered(q: string): SQL[] {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const paths = [
    sql`select id from shipments where reference = ${text}`,
    sql`select id from shipments where old_number = ${normalizeCode(q)}`,
  ];
  if (isShipmentNumber(compact)) {
    paths.push(sql`select id from shipments where number = ${compact}`);
  }
  return paths;
}
export const idsNumbered = (q: string): SQL => sql`(${sql.join(numbered(q), sql` union `)})`;

/** كل ما قد يعنيه النص المكتوب في خانة البحث */
export function matching(actor: Actor, q: string, slice: Slice): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const phone = normalizeIraqiMobile(q);
  const paths = numbered(q);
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

const ofEach = (places: Place[], where: SQL | undefined, depth: number) =>
  places.map(
    ({ column, branches }) => sql`(select recent.id from (${branches}) as place(id)
      cross join lateral (select ${shipments.id} from ${shipments}
        where ${column} = place.id and ${where} order by ${shipments.id} desc limit ${depth}) recent)`,
  );

/**
 * آخر شحنات كل فرع، من فهرس كل عمود وحده. فرع جديد له عشر شحنات
 * لا نجدها بالمرور على آخر ما في الشركة.
 */
export function latestAt(places: Place[], where: SQL | undefined, depth: number): SQL | undefined {
  if (places.length === 0) return undefined;
  return sql`(${sql.join(ofEach(places, where, depth), sql` union `)})`;
}

/**
 * للعد وحده: نتوقف حين نبلغ أكثر ما يُعد، ولا نرتب شحنات كل فروع الإقليم.
 * الشحنة قد تأتي من كل عمود مرة، فنأخذ العدد مضروباً بالأعمدة.
 */
export function someAt(places: Place[], where: SQL | undefined, depth: number): SQL | undefined {
  if (places.length === 0) return undefined;
  return sql`(select id from (${sql.join(ofEach(places, where, depth), sql` union all `)}) as every_way(id)
    limit ${depth * places.length})`;
}

/** أكثر ما يُرتَّب كله من أيام التسليم. فوقها المرور من الأحدث أسرع، فالمسلّمات كثيرة */
const SORTED_DAYS = 7;
/**
 * ما سُلّم في أيام قليلة نبدأ من فهرس وقت تسليمه. القاعدة وحدها تمر على كل ما أُضيف بعدها
 * بحثاً عنه، لأنها لا تعرف أن الشحنة تُسلَّم بعد أيام من إضافتها.
 */
export function deliveredWithin(
  { deliveredFrom, deliveredTo }: Filters,
  where: SQL | undefined,
  depth: number,
): SQL | undefined {
  if (!deliveredFrom || !deliveredTo || deliveredTo >= addDays(deliveredFrom, SORTED_DAYS)) {
    return undefined;
  }
  return sql`(select ${shipments.id} from ${shipments} where ${where}
    order by ${shipments.id} + 0 desc limit ${depth})`;
}

/**
 * المرور من فروعه يسبق غيره حين لا يضيّق الفلتر شيئاً: لا فلتر سوى المكان والأيام، أو «سُلّمت» وهي أكثر الشحنات.
 * ما سواهما نادر في الفرع وله فهرسه، فالمرور من كل فرع يقرأ شحناته كلها بحثاً عن القليل.
 */
export function isBroad({ status, ...filters }: Filters): boolean {
  if (status !== undefined && status !== "delivered") return false;
  const { atBranchId, branchId, regionId, createdFrom, createdTo, ...rest } = filters;
  // أيام التسليم لها فهرسها. الشحنة قد تُسلَّم بعد شهر من إضافتها، فلا يحد المرور من الفروع أول
  const { deliveredTo, ...narrow } = rest;
  return Object.values(narrow).every((value) => value === undefined);
}
